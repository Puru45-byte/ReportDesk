const crypto = require("crypto");
const express = require("express");
const rateLimit = require("express-rate-limit");
const Razorpay = require("razorpay");
const { pool, query } = require("../db");
const { CURRENCY, SLABS, getPricePaise } = require("../config/pricing");
const { attachUser, requireAuth } = require("../middleware/auth");
const { isUuid } = require("../utils/reportValidation");

const router = express.Router();

function getRazorpayClient() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return new Razorpay({ key_id: keyId, key_secret: keySecret });
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const orderRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => (req.user && req.user.id ? "u:" + req.user.id : req.ip),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many payment attempts. Please wait 15 minutes and try again." }
});

router.get("/pricing", (req, res) => {
  return res.json({ currency: CURRENCY, slabs: SLABS });
});

router.get("/orders", attachUser, requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT o.id,
              COALESCE(r.title, NULLIF(o.report_title, ''), 'Report') AS report_title,
              o.amount_paise,
              o.currency,
              o.status,
              o.created_at,
              NULL::text AS receipt_url
       FROM public.orders o
       LEFT JOIN public.reports r ON r.id = o.report_id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );
    return res.json({ orders: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.post("/payments/order", attachUser, requireAuth, orderRateLimiter, async (req, res, next) => {
  try {
    const reportId = req.body && req.body.report_id;
    if (!isUuid(reportId)) {
      return res.status(400).json({ error: "Invalid report ID." });
    }

    const rzp = getRazorpayClient();
    if (!rzp) {
      return res.status(503).json({ error: "Payments are not configured on the server yet." });
    }

    const repRes = await query(
      `SELECT id, title, status, page_range, unlocked_at
       FROM public.reports
       WHERE id = $1 AND user_id = $2`,
      [reportId, req.user.id]
    );

    if (!repRes.rows.length) {
      return res.status(404).json({ error: "Report not found." });
    }

    const report = repRes.rows[0];
    if (report.unlocked_at || report.status === "paid" || report.status === "downloaded") {
      return res.status(409).json({
        already_paid: true,
        error: "This report is already unlocked."
      });
    }

    const amountPaise = getPricePaise(report.page_range);
    if (amountPaise === null) {
      return res.status(400).json({
        error: "Price is not configured for the selected report length yet."
      });
    }

    // Reuse an open 'created' order for the same report and amount under 30 minutes old
    const openOrderRes = await query(
      `SELECT razorpay_order_id, amount_paise, currency
       FROM public.orders
       WHERE report_id = $1
         AND user_id = $2
         AND status = 'created'
         AND amount_paise = $3
         AND created_at > now() - interval '30 minutes'
       ORDER BY created_at DESC
       LIMIT 1`,
      [report.id, req.user.id, amountPaise]
    );

    let rzpOrderId;
    if (openOrderRes.rows.length) {
      rzpOrderId = openOrderRes.rows[0].razorpay_order_id;
    } else {
      const receipt = ("rd_" + report.id.replace(/-/g, "").slice(0, 16) + "_" + Date.now().toString(36)).slice(0, 40);
      const rzpOrder = await rzp.orders.create({
        amount: amountPaise,
        currency: CURRENCY,
        receipt,
        notes: {
          report_id: report.id,
          user_id: req.user.id,
          page_range: report.page_range
        }
      });
      rzpOrderId = rzpOrder.id;

      await query(
        `INSERT INTO public.orders (user_id, report_id, report_title, razorpay_order_id, amount_paise, currency, status, receipt)
         VALUES ($1, $2, $3, $4, $5, $6, 'created', $7)`,
        [req.user.id, report.id, report.title || "Untitled report", rzpOrderId, amountPaise, CURRENCY, receipt]
      );
    }

    return res.json({
      order_id: rzpOrderId,
      key_id: process.env.RAZORPAY_KEY_ID,
      amount: amountPaise,
      currency: CURRENCY,
      prefill: {
        name: req.user.name || "",
        email: req.user.email || "",
        contact: req.user.phone || ""
      }
    });
  } catch (err) {
    return next(err);
  }
});

async function unlockOrderAndReport(client, orderRow, paymentId) {
  await client.query(
    `UPDATE public.orders
     SET status = 'paid',
         razorpay_payment_id = COALESCE(razorpay_payment_id, $1),
         paid_at = COALESCE(paid_at, now()),
         failure_reason = NULL
     WHERE id = $2`,
    [paymentId, orderRow.id]
  );

  if (orderRow.report_id) {
    await client.query(
      `UPDATE public.reports
       SET status = CASE WHEN status = 'downloaded' THEN 'downloaded' ELSE 'paid' END,
           unlocked_at = COALESCE(unlocked_at, now()),
           updated_at = now()
       WHERE id = $1`,
      [orderRow.report_id]
    );
  }
}

router.post("/payments/verify", attachUser, requireAuth, async (req, res, next) => {
  try {
    const orderId = req.body && typeof req.body.razorpay_order_id === "string" ? req.body.razorpay_order_id.trim() : "";
    const paymentId = req.body && typeof req.body.razorpay_payment_id === "string" ? req.body.razorpay_payment_id.trim() : "";
    const signature = req.body && typeof req.body.razorpay_signature === "string" ? req.body.razorpay_signature.trim() : "";

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ error: "Missing payment verification fields." });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    const rzp = getRazorpayClient();
    if (!secret || !rzp) {
      return res.status(503).json({ error: "Payments are not configured on the server." });
    }

    const orderRes = await query(
      `SELECT id, user_id, report_id, amount_paise, currency, status, razorpay_payment_id
       FROM public.orders
       WHERE razorpay_order_id = $1 AND user_id = $2`,
      [orderId, req.user.id]
    );

    if (!orderRes.rows.length) {
      return res.status(404).json({ error: "Order not found." });
    }

    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(orderId + "|" + paymentId)
      .digest("hex");

    if (!timingSafeHexEqual(expectedSig, signature)) {
      return res.status(400).json({ error: "Invalid payment signature." });
    }

    const orderRow = orderRes.rows[0];
    if (orderRow.status === "paid") {
      if (orderRow.report_id) {
        await query(
          `UPDATE public.reports
           SET status = CASE WHEN status = 'downloaded' THEN 'downloaded' ELSE 'paid' END,
               unlocked_at = COALESCE(unlocked_at, now())
           WHERE id = $1`,
          [orderRow.report_id]
        );
      }
      return res.json({ unlocked: true, status: "paid" });
    }

    if (orderRow.status === "refunded") {
      return res.status(400).json({ error: "This order was refunded." });
    }

    // Confirm payment status & amount via Razorpay API
    const payment = await rzp.payments.fetch(paymentId);
    if (
      !payment ||
      payment.order_id !== orderId ||
      Number(payment.amount) !== Number(orderRow.amount_paise) ||
      (payment.status !== "captured" && payment.status !== "authorized")
    ) {
      return res.status(400).json({ error: "Payment could not be confirmed with Razorpay." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        "SELECT id, report_id, status FROM public.orders WHERE id = $1 FOR UPDATE",
        [orderRow.id]
      );
      if (locked.rows.length && locked.rows[0].status !== "paid") {
        await unlockOrderAndReport(client, locked.rows[0], paymentId);
      }
      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    return res.json({ unlocked: true, status: "paid" });
  } catch (err) {
    return next(err);
  }
});

async function webhookHandler(req, res, next) {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.get("x-razorpay-signature");
    if (!webhookSecret || !signature || !Buffer.isBuffer(req.body)) {
      return res.status(400).json({ error: "Invalid webhook signature." });
    }

    const expectedSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(req.body)
      .digest("hex");

    if (!timingSafeHexEqual(expectedSig, String(signature))) {
      return res.status(400).json({ error: "Invalid webhook signature." });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON payload." });
    }

    const eventType = String((event && event.event) || "");
    const eventId = req.get("x-razorpay-event-id");

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      if (eventId) {
        const dedupe = await client.query(
          `INSERT INTO public.webhook_events (event_id, type)
           VALUES ($1, $2)
           ON CONFLICT (event_id) DO NOTHING
           RETURNING event_id`,
          [String(eventId), eventType]
        );
        if (!dedupe.rows.length) {
          await client.query("COMMIT");
          return res.json({ ok: true, duplicate: true });
        }
      }

      const payload = (event && event.payload) || {};
      const payEntity = payload.payment && payload.payment.entity;
      const ordEntity = payload.order && payload.order.entity;
      const refEntity = payload.refund && payload.refund.entity;

      if (eventType === "payment.captured" || eventType === "order.paid") {
        const rzpOrderId =
          (payEntity && payEntity.order_id) || (ordEntity && ordEntity.id) || "";
        const rzpPaymentId = (payEntity && payEntity.id) || null;
        const paidAmount = Number(
          (payEntity && payEntity.amount) || (ordEntity && ordEntity.amount_paid) || (ordEntity && ordEntity.amount) || 0
        );

        if (rzpOrderId) {
          const ordRes = await client.query(
            `SELECT id, report_id, amount_paise, status
             FROM public.orders
             WHERE razorpay_order_id = $1
             FOR UPDATE`,
            [rzpOrderId]
          );
          if (ordRes.rows.length) {
            const ord = ordRes.rows[0];
            if (ord.status !== "paid" && ord.status !== "refunded" && Number(ord.amount_paise) === paidAmount) {
              await unlockOrderAndReport(client, ord, rzpPaymentId);
            }
          }
        }
      } else if (eventType === "payment.failed") {
        const rzpOrderId = (payEntity && payEntity.order_id) || "";
        const reason = String(
          (payEntity && (payEntity.error_description || payEntity.error_reason)) || "Payment failed"
        ).slice(0, 300);
        if (rzpOrderId) {
          await client.query(
            `UPDATE public.orders
             SET status = 'failed',
                 failure_reason = $1
             WHERE razorpay_order_id = $2
               AND status NOT IN ('paid', 'refunded')`,
            [reason, rzpOrderId]
          );
        }
      } else if (eventType === "refund.processed") {
        const rzpPaymentId = (refEntity && refEntity.payment_id) || (payEntity && payEntity.id) || "";
        const refundAmount = Number((refEntity && refEntity.amount) || 0);
        if (rzpPaymentId) {
          const ordRes = await client.query(
            `SELECT id, report_id, amount_paise, status
             FROM public.orders
             WHERE razorpay_payment_id = $1
             FOR UPDATE`,
            [rzpPaymentId]
          );
          if (ordRes.rows.length) {
            const ord = ordRes.rows[0];
            if (ord.status === "paid" && refundAmount >= Number(ord.amount_paise)) {
              await client.query(
                `UPDATE public.orders
                 SET status = 'refunded',
                     refunded_at = COALESCE(refunded_at, now())
                 WHERE id = $1`,
                [ord.id]
              );
              if (ord.report_id) {
                await client.query(
                  `UPDATE public.reports
                   SET status = 'draft',
                       unlocked_at = NULL,
                       state = jsonb_set(
                         state,
                         '{step}',
                         to_jsonb(LEAST(GREATEST(COALESCE((state->>'step')::int, 1), 1), 3))
                       ),
                       updated_at = now()
                   WHERE id = $1`,
                  [ord.report_id]
                );
              }
            }
          }
        }
      }

      await client.query("COMMIT");
      return res.json({ ok: true });
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    return next(err);
  }
}

module.exports = { router, webhookHandler };
