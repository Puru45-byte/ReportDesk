const express = require("express");
const { pool, query } = require("../db");
const { attachUser, requireAuth } = require("../middleware/auth");
const {
  isUuid,
  isImageKey,
  validateReportState,
  detectImageMime,
  MAX_IMAGE_BYTES
} = require("../utils/reportValidation");

const router = express.Router();
const reportJsonParser = express.json({ limit: "1mb" });
const imageRawParser = express.raw({ type: () => true, limit: "3mb" });

function serializeReport(row) {
  const unlocked = Boolean(row.unlocked_at) && row.status !== "draft";
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    page_range: row.page_range,
    state: row.state,
    unlocked,
    unlocked_at: row.unlocked_at,
    updated_at: row.updated_at
  };
}

router.use(attachUser, requireAuth);

router.post("/", reportJsonParser, async (req, res, next) => {
  try {
    const check = validateReportState(req.body, false);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }

    const inserted = await query(
      `INSERT INTO public.reports (user_id, title, status, page_range, state)
       VALUES ($1, $2, 'draft', $3, $4::jsonb)
       RETURNING id, title, status, page_range, state, unlocked_at, updated_at`,
      [req.user.id, check.title, check.value.range, JSON.stringify(check.value)]
    );

    return res.status(201).json({ report: serializeReport(inserted.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, title, status, page_range, updated_at
       FROM public.reports
       WHERE user_id = $1
       ORDER BY updated_at DESC`,
      [req.user.id]
    );
    return res.json({ reports: result.rows });
  } catch (err) {
    return next(err);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) {
      return res.status(404).json({ error: "Report not found." });
    }

    const repRes = await query(
      `SELECT id, title, status, page_range, state, unlocked_at, updated_at
       FROM public.reports
       WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );

    if (!repRes.rows.length) {
      return res.status(404).json({ error: "Report not found." });
    }

    const imgRes = await query(
      `SELECT key, mime, data
       FROM public.report_images
       WHERE report_id = $1`,
      [req.params.id]
    );

    const images = {};
    imgRes.rows.forEach((row) => {
      images[row.key] = `data:${row.mime};base64,${row.data.toString("base64")}`;
    });

    return res.json({
      report: serializeReport(repRes.rows[0]),
      images
    });
  } catch (err) {
    return next(err);
  }
});

router.put("/:id", reportJsonParser, async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) {
      return res.status(404).json({ error: "Report not found." });
    }

    const existingRes = await query(
      `SELECT id, status, page_range, unlocked_at
       FROM public.reports
       WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );

    if (!existingRes.rows.length) {
      return res.status(404).json({ error: "Report not found." });
    }

    const existing = existingRes.rows[0];
    const unlocked = Boolean(existing.unlocked_at) && existing.status !== "draft";

    const payload = req.body && req.body.state ? req.body.state : req.body;
    const check = validateReportState(payload, unlocked);
    if (!check.ok) {
      return res.status(400).json({ error: check.error });
    }

    if (unlocked && check.value.range !== existing.page_range) {
      return res.status(400).json({ error: "Report length cannot be changed after payment." });
    }

    let nextStatus = existing.status;
    if (unlocked && req.body && req.body.downloaded === true) {
      nextStatus = "downloaded";
    }

    const updated = await query(
      `UPDATE public.reports
       SET title = $1,
           page_range = $2,
           state = $3::jsonb,
           status = $4,
           updated_at = now()
       WHERE id = $5 AND user_id = $6
       RETURNING id, title, status, page_range, state, unlocked_at, updated_at`,
      [
        check.title,
        check.value.range,
        JSON.stringify(check.value),
        nextStatus,
        req.params.id,
        req.user.id
      ]
    );

    return res.json({ report: serializeReport(updated.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

router.put("/:id/images/:key", imageRawParser, async (req, res, next) => {
  try {
    if (!isUuid(req.params.id) || !isImageKey(req.params.key)) {
      return res.status(400).json({ error: "Invalid report or image key." });
    }

    const ownRes = await query(
      "SELECT id FROM public.reports WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    if (!ownRes.rows.length) {
      return res.status(404).json({ error: "Report not found." });
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "Empty image payload." });
    }
    if (req.body.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: "Image must be 3 MB or smaller." });
    }

    const mime = detectImageMime(req.body);
    if (!mime) {
      return res.status(400).json({ error: "Only PNG, JPEG, WebP, or GIF images are allowed." });
    }

    const countRes = await query(
      `SELECT count(*) AS total,
              bool_or(key = $2) AS exists_key
       FROM public.report_images
       WHERE report_id = $1`,
      [req.params.id, req.params.key]
    );
    const total = Number(countRes.rows[0].total || 0);
    const existsKey = Boolean(countRes.rows[0].exists_key);
    if (!existsKey && total >= 20) {
      return res.status(400).json({ error: "Maximum 20 images allowed per report." });
    }

    await query(
      `INSERT INTO public.report_images (report_id, key, mime, data)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (report_id, key)
       DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, created_at = now()`,
      [req.params.id, req.params.key, mime, req.body]
    );

    await query("UPDATE public.reports SET updated_at = now() WHERE id = $1 AND user_id = $2", [
      req.params.id,
      req.user.id
    ]);

    return res.json({ ok: true, key: req.params.key, mime });
  } catch (err) {
    return next(err);
  }
});

router.get("/:id/images/:key", async (req, res, next) => {
  try {
    if (!isUuid(req.params.id) || !isImageKey(req.params.key)) {
      return res.status(404).end();
    }

    const imgRes = await query(
      `SELECT i.mime, i.data
       FROM public.report_images i
       JOIN public.reports r ON r.id = i.report_id
       WHERE i.report_id = $1 AND i.key = $2 AND r.user_id = $3`,
      [req.params.id, req.params.key, req.user.id]
    );

    if (!imgRes.rows.length) {
      return res.status(404).end();
    }

    res.set("Content-Type", imgRes.rows[0].mime);
    res.set("Cache-Control", "private, max-age=300");
    return res.send(imgRes.rows[0].data);
  } catch (err) {
    return next(err);
  }
});

router.delete("/:id/images/:key", async (req, res, next) => {
  try {
    if (!isUuid(req.params.id) || !isImageKey(req.params.key)) {
      return res.status(400).json({ error: "Invalid report or image key." });
    }

    const ownRes = await query(
      "SELECT id FROM public.reports WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    if (!ownRes.rows.length) {
      return res.status(404).json({ error: "Report not found." });
    }

    await query(
      "DELETE FROM public.report_images WHERE report_id = $1 AND key = $2",
      [req.params.id, req.params.key]
    );
    await query("UPDATE public.reports SET updated_at = now() WHERE id = $1 AND user_id = $2", [
      req.params.id,
      req.user.id
    ]);

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    if (!isUuid(req.params.id)) {
      return res.status(404).json({ error: "Report not found." });
    }

    const del = await query(
      "DELETE FROM public.reports WHERE id = $1 AND user_id = $2 RETURNING id",
      [req.params.id, req.user.id]
    );

    if (!del.rows.length) {
      return res.status(404).json({ error: "Report not found." });
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/duplicate", async (req, res, next) => {
  const client = await pool.connect();
  try {
    if (!isUuid(req.params.id)) {
      return res.status(404).json({ error: "Report not found." });
    }

    await client.query("BEGIN");

    const srcRes = await client.query(
      `SELECT id, title, page_range, state
       FROM public.reports
       WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );

    if (!srcRes.rows.length) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Report not found." });
    }

    const src = srcRes.rows[0];
    const baseName = String((src.state && src.state.name) || src.title || "Untitled report").trim();
    const copyName = (baseName + " (Copy)").slice(0, 160);
    const nextState = Object.assign({}, src.state || {}, {
      name: copyName,
      step: Math.min(Number((src.state && src.state.step) || 1), 3)
    });

    const insRes = await client.query(
      `INSERT INTO public.reports (user_id, title, status, page_range, state, unlocked_at)
       VALUES ($1, $2, 'draft', $3, $4::jsonb, NULL)
       RETURNING id, title, status, page_range, state, unlocked_at, updated_at`,
      [req.user.id, copyName, src.page_range, JSON.stringify(nextState)]
    );
    const copyRow = insRes.rows[0];

    await client.query(
      `INSERT INTO public.report_images (report_id, key, mime, data)
       SELECT $1, key, mime, data
       FROM public.report_images
       WHERE report_id = $2`,
      [copyRow.id, src.id]
    );

    await client.query("COMMIT");
    return res.status(201).json({ report: serializeReport(copyRow) });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    return next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
