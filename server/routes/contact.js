const express = require("express");
const rateLimit = require("express-rate-limit");
const { query } = require("../db");
const { attachUser } = require("../middleware/auth");
const { validateName, validateEmail } = require("../utils/validation");
const { sendContactNotification } = require("../utils/mailer");

const router = express.Router();

const VALID_TOPICS = new Set([
  "Payment or unlock issue",
  "Refund request",
  "Bug or formatting issue",
  "Account help",
  "General feedback"
]);

const contactRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many messages sent. Please wait 15 minutes or email reportdesk@outlook.in directly." }
});

router.post("/contact", attachUser, contactRateLimiter, async (req, res, next) => {
  try {
    const nameCheck = validateName(req.body && req.body.name);
    if (!nameCheck.ok) {
      return res.status(400).json({ error: nameCheck.error, field: "name" });
    }

    const emailCheck = validateEmail(req.body && req.body.email);
    if (!emailCheck.ok) {
      return res.status(400).json({ error: emailCheck.error, field: "email" });
    }

    const topic = String((req.body && req.body.topic) || "").trim();
    if (!VALID_TOPICS.has(topic)) {
      return res.status(400).json({ error: "Select a valid topic.", field: "topic" });
    }

    const orderId = String((req.body && req.body.order_id) || "").trim();
    if (orderId.length > 64) {
      return res.status(400).json({ error: "Order ID must be 64 characters or fewer.", field: "order_id" });
    }

    const message = String((req.body && req.body.message) || "").trim();
    if (message.length < 10 || message.length > 2000) {
      return res.status(400).json({
        error: "Message must be between 10 and 2000 characters.",
        field: "message"
      });
    }

    const userId = req.user ? req.user.id : null;
    const ip = String(req.ip || "").slice(0, 128);

    const inserted = await query(
      `INSERT INTO public.contact_messages (user_id, name, email, topic, order_id, message, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, created_at`,
      [userId, nameCheck.value, emailCheck.value, topic, orderId, message, ip]
    );

    const saved = inserted.rows[0];

    try {
      await sendContactNotification({
        id: saved.id,
        name: nameCheck.value,
        email: emailCheck.value,
        topic,
        orderId,
        message
      });
    } catch (mailErr) {
      console.error("Contact email send error:", mailErr && mailErr.message ? mailErr.message : mailErr);
    }

    return res.status(201).json({
      ok: true,
      id: saved.id,
      message: "Thanks for reaching out. Your message has been received."
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
