const express = require("express");
const { query } = require("../db");
const {
  validateName,
  validateIndianPhone,
  validatePassword,
  hashPassword,
  verifyPassword
} = require("../utils/validation");
const { attachUser, requireAuth, createAuthRateLimiter } = require("../middleware/auth");

const router = express.Router();
const accountLimiter = createAuthRateLimiter();
const passwordLimiter = createAuthRateLimiter();
const sessionLimiter = createAuthRateLimiter();

router.patch("/account", attachUser, requireAuth, accountLimiter, async (req, res, next) => {
  try {
    const nameCheck = validateName(req.body && req.body.name);
    if (!nameCheck.ok) {
      return res.status(400).json({ error: nameCheck.error, field: "name" });
    }

    const phoneCheck = validateIndianPhone(req.body && req.body.phone);
    if (!phoneCheck.ok) {
      return res.status(400).json({ error: phoneCheck.error, field: "phone" });
    }

    const updated = await query(
      `UPDATE public.users
       SET name = $1, phone = $2, updated_at = now()
       WHERE id = $3
       RETURNING id, name, email, phone, avatar_url,
                 (password_hash IS NOT NULL) AS has_password,
                 (google_id IS NOT NULL) AS google_linked`,
      [nameCheck.value, phoneCheck.value, req.user.id]
    );

    if (!updated.rows.length) {
      return res.status(404).json({ error: "Account not found." });
    }

    const row = updated.rows[0];
    return res.json({
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        avatar_url: row.avatar_url || null,
        needs_phone: !row.phone,
        has_password: Boolean(row.has_password),
        google_linked: Boolean(row.google_linked)
      }
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/account/password", attachUser, requireAuth, passwordLimiter, async (req, res, next) => {
  try {
    const currentPassword =
      typeof (req.body && req.body.current_password) === "string" ? req.body.current_password : "";
    const newPasswordRaw =
      typeof (req.body && req.body.new_password) === "string" ? req.body.new_password : "";

    const rowRes = await query(
      "SELECT password_hash FROM public.users WHERE id = $1",
      [req.user.id]
    );
    if (!rowRes.rows.length) {
      return res.status(404).json({ error: "Account not found." });
    }

    const passwordHash = rowRes.rows[0].password_hash;
    if (!passwordHash) {
      return res.status(400).json({
        error: "This account signs in with Google and does not use a password."
      });
    }

    if (!currentPassword) {
      return res.status(400).json({ error: "Enter your current password.", field: "current_password" });
    }

    const validCurrent = await verifyPassword(passwordHash, currentPassword);
    if (!validCurrent) {
      return res.status(400).json({ error: "Current password is incorrect.", field: "current_password" });
    }

    const newCheck = validatePassword(newPasswordRaw);
    if (!newCheck.ok) {
      return res.status(400).json({ error: newCheck.error, field: "new_password" });
    }

    const nextHash = await hashPassword(newCheck.value);
    await query(
      "UPDATE public.users SET password_hash = $1, updated_at = now() WHERE id = $2",
      [nextHash, req.user.id]
    );

    // Delete all OTHER active sessions for this user so other devices are signed out
    if (req.sessionTokenHash) {
      await query(
        "DELETE FROM public.sessions WHERE user_id = $1 AND id <> $2",
        [req.user.id, req.sessionTokenHash]
      );
    } else {
      await query("DELETE FROM public.sessions WHERE user_id = $1", [req.user.id]);
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.post("/account/logout-others", attachUser, requireAuth, sessionLimiter, async (req, res, next) => {
  try {
    if (req.sessionTokenHash) {
      await query(
        "DELETE FROM public.sessions WHERE user_id = $1 AND id <> $2",
        [req.user.id, req.sessionTokenHash]
      );
    } else {
      await query("DELETE FROM public.sessions WHERE user_id = $1", [req.user.id]);
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
