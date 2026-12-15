const crypto = require("crypto");
const express = require("express");
const { OAuth2Client } = require("google-auth-library");
const { pool, query } = require("../db");
const {
  validateName,
  validateIndianPhone,
  validateEmail,
  validatePassword,
  hashPassword,
  verifyPassword
} = require("../utils/validation");
const {
  createSession,
  destroySession,
  attachUser,
  requireAuth,
  createAuthRateLimiter
} = require("../middleware/auth");

const router = express.Router();
const registerLimiter = createAuthRateLimiter();
const loginLimiter = createAuthRateLimiter();
const OAUTH_COOKIE_NAME = "rd_oauth";
const ALLOWED_NEXT_PAGES = new Set([
  "index.html",
  "reports.html",
  "orders.html",
  "account.html",
  "help.html"
]);

function sanitizeNext(raw) {
  if (!raw || typeof raw !== "string") return "/index.html#create";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("\\") || trimmed.startsWith("//") || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return "/index.html#create";
  }
  const clean = trimmed.replace(/^\/+/, "");
  const hashIdx = clean.indexOf("#");
  const page = hashIdx >= 0 ? clean.slice(0, hashIdx) : clean;
  const hash = hashIdx >= 0 ? clean.slice(hashIdx + 1) : "";
  if (!ALLOWED_NEXT_PAGES.has(page)) {
    return "/index.html#create";
  }
  if (hash && !/^[a-zA-Z0-9_-]{1,40}$/.test(hash)) {
    return "/" + page;
  }
  return "/" + page + (hash ? "#" + hash : "");
}

function signOAuthPayload(payload) {
  const secret = process.env.SESSION_SECRET;
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyOAuthPayload(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", process.env.SESSION_SECRET)
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!data || typeof data.state !== "string" || typeof data.codeVerifier !== "string") {
      return null;
    }
    if (typeof data.exp !== "number" || data.exp < Date.now()) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function resolveGoogleRedirectUri(req) {
  const configured = (process.env.GOOGLE_REDIRECT_URI || "").trim();
  const host = req && req.get ? String(req.get("host") || "").toLowerCase() : "";
  const isLocalHost = host.startsWith("localhost:") || host.startsWith("127.0.0.1:");

  // Use explicit non-localhost redirect URI if configured
  if (configured && (!/^http:\/\/localhost(?::|\/|$)/i.test(configured) || isLocalHost)) {
    return configured;
  }

  // On Vercel, fall back safely to the verified Vercel host or production domain
  const trustedProd = (process.env.VERCEL_PROJECT_PRODUCTION_URL || "").toLowerCase();
  const trustedPreview = (process.env.VERCEL_URL || "").toLowerCase();
  if (host && (host === trustedProd || host === trustedPreview)) {
    return `https://${host}/api/auth/google/callback`;
  }
  if (trustedProd) {
    return `https://${trustedProd}/api/auth/google/callback`;
  }
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, "") + "/api/auth/google/callback";
  }
  return configured || null;
}

function getGoogleClient(req) {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const redirectUri = resolveGoogleRedirectUri(req);
  if (!clientId || !clientSecret || !redirectUri) {
    return null;
  }
  return new OAuth2Client(clientId, clientSecret, redirectUri);
}

router.post("/register", registerLimiter, async (req, res, next) => {
  try {
    const nameCheck = validateName(req.body && req.body.name);
    if (!nameCheck.ok) return res.status(400).json({ error: nameCheck.error, field: "name" });

    const phoneCheck = validateIndianPhone(req.body && req.body.phone);
    if (!phoneCheck.ok) return res.status(400).json({ error: phoneCheck.error, field: "phone" });

    const emailCheck = validateEmail(req.body && req.body.email);
    if (!emailCheck.ok) return res.status(400).json({ error: emailCheck.error, field: "email" });

    const passCheck = validatePassword(req.body && req.body.password);
    if (!passCheck.ok) return res.status(400).json({ error: passCheck.error, field: "password" });

    const existing = await query("SELECT id FROM public.users WHERE email = $1", [emailCheck.value]);
    if (existing.rows.length) {
      return res.status(409).json({
        error: "An account with this email already exists. Please log in."
      });
    }

    const passwordHash = await hashPassword(passCheck.value);
    const inserted = await query(
      `INSERT INTO public.users (name, phone, email, password_hash, last_login_at)
       VALUES ($1, $2, $3, $4, now())
       RETURNING id, name, phone, email, avatar_url`,
      [nameCheck.value, phoneCheck.value, emailCheck.value, passwordHash]
    );

    const user = inserted.rows[0];
    await createSession(req, res, user.id);

    return res.status(201).json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatar_url: user.avatar_url || null,
        needs_phone: false,
        has_password: true,
        google_linked: false
      }
    });
  } catch (err) {
    if (err && err.code === "23505") {
      return res.status(409).json({
        error: "An account with this email already exists. Please log in."
      });
    }
    return next(err);
  }
});

router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const emailCheck = validateEmail(req.body && req.body.email);
    const password = typeof (req.body && req.body.password) === "string" ? req.body.password : "";

    if (!emailCheck.ok || !password) {
      return res.status(401).json({ error: "Incorrect email or password" });
    }

    const result = await query(
      `SELECT id, name, email, phone, password_hash, google_id, avatar_url
       FROM public.users
       WHERE email = $1`,
      [emailCheck.value]
    );

    if (!result.rows.length) {
      return res.status(401).json({ error: "Incorrect email or password" });
    }

    const user = result.rows[0];
    const valid = await verifyPassword(user.password_hash, password);
    if (!valid) {
      return res.status(401).json({ error: "Incorrect email or password" });
    }

    await query("UPDATE public.users SET last_login_at = now(), updated_at = now() WHERE id = $1", [
      user.id
    ]);
    await createSession(req, res, user.id);

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || "",
        avatar_url: user.avatar_url || null,
        needs_phone: !user.phone,
        has_password: Boolean(user.password_hash),
        google_linked: Boolean(user.google_id)
      }
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    await destroySession(req, res);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get("/me", attachUser, (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not logged in." });
  }
  return res.json(req.user);
});

router.post("/phone", attachUser, requireAuth, async (req, res, next) => {
  try {
    const phoneCheck = validateIndianPhone(req.body && req.body.phone);
    if (!phoneCheck.ok) {
      return res.status(400).json({ error: phoneCheck.error, field: "phone" });
    }

    await query(
      "UPDATE public.users SET phone = $1, updated_at = now() WHERE id = $2",
      [phoneCheck.value, req.user.id]
    );

    const nextTarget = sanitizeNext(req.body && req.body.next);
    return res.json({ ok: true, redirect: nextTarget });
  } catch (err) {
    return next(err);
  }
});

router.get("/google", async (req, res, next) => {
  try {
    const oauth2Client = getGoogleClient(req);
    if (!oauth2Client) {
      return res.redirect("/login.html?error=google_not_configured");
    }

    const state = crypto.randomBytes(24).toString("hex");
    const codes = await oauth2Client.generateCodeVerifierAsync();
    const safeNext = sanitizeNext(typeof req.query.next === "string" ? req.query.next : "");

    const cookieVal = signOAuthPayload({
      state,
      codeVerifier: codes.codeVerifier,
      next: safeNext,
      exp: Date.now() + 10 * 60 * 1000
    });

    res.cookie(OAUTH_COOKIE_NAME, cookieVal, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 10 * 60 * 1000
    });

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: "online",
      scope: ["openid", "email", "profile"],
      state,
      code_challenge: codes.codeChallenge,
      code_challenge_method: "S256",
      prompt: "select_account"
    });

    return res.redirect(authUrl);
  } catch (err) {
    return next(err);
  }
});

router.get("/google/callback", async (req, res) => {
  const clearOAuthCookie = () => {
    res.clearCookie(OAUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/"
    });
  };

  try {
    if (req.query.error) {
      clearOAuthCookie();
      return res.redirect("/login.html?error=google_cancelled");
    }

    const oauth2Client = getGoogleClient(req);
    if (!oauth2Client) {
      clearOAuthCookie();
      return res.redirect("/login.html?error=google_not_configured");
    }

    const rawOAuthCookie = req.cookies && req.cookies[OAUTH_COOKIE_NAME];
    const oauthData = verifyOAuthPayload(rawOAuthCookie);
    clearOAuthCookie();

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    if (!oauthData || !code || !state) {
      return res.redirect("/login.html?error=google_state");
    }

    const stateA = Buffer.from(oauthData.state);
    const stateB = Buffer.from(state);
    if (stateA.length !== stateB.length || !crypto.timingSafeEqual(stateA, stateB)) {
      return res.redirect("/login.html?error=google_state");
    }

    const safeNext = sanitizeNext(oauthData.next);

    const tokenRes = await oauth2Client.getToken({
      code,
      codeVerifier: oauthData.codeVerifier
    });
    const idToken = tokenRes.tokens && tokenRes.tokens.id_token;
    if (!idToken) {
      return res.redirect("/login.html?error=google_failed");
    }

    const ticket = await oauth2Client.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email || payload.email_verified !== true) {
      return res.redirect("/login.html?error=google_unverified");
    }

    const googleId = String(payload.sub);
    const email = String(payload.email).trim().toLowerCase();
    const rawName = String(payload.name || email.split("@")[0] || "Student").trim().replace(/\s+/g, " ");
    const name = rawName.length >= 2 ? rawName.slice(0, 80) : "Student";
    const avatarUrl = payload.picture ? String(payload.picture) : null;

    const client = await pool.connect();
    let user;
    let linkedFromPassword = false;

    try {
      await client.query("BEGIN");

      const byGoogle = await client.query(
        `SELECT id, name, phone, email, google_id, avatar_url
         FROM public.users
         WHERE google_id = $1`,
        [googleId]
      );

      if (byGoogle.rows.length) {
        const updated = await client.query(
          `UPDATE public.users
           SET name = COALESCE(NULLIF(name, ''), $1),
               avatar_url = COALESCE($2, avatar_url),
               last_login_at = now(),
               updated_at = now()
           WHERE id = $3
           RETURNING id, name, phone, email, avatar_url`,
          [name, avatarUrl, byGoogle.rows[0].id]
        );
        user = updated.rows[0];
      } else {
        const byEmail = await client.query(
          `SELECT id, name, phone, email, password_hash, google_id, avatar_url
           FROM public.users
           WHERE email = $1`,
          [email]
        );

        if (byEmail.rows.length) {
          const existing = byEmail.rows[0];
          linkedFromPassword = Boolean(existing.password_hash && !existing.google_id);
          const updated = await client.query(
            `UPDATE public.users
             SET google_id = $1,
                 password_hash = NULL,
                 avatar_url = COALESCE(avatar_url, $2),
                 last_login_at = now(),
                 updated_at = now()
             WHERE id = $3
             RETURNING id, name, phone, email, avatar_url`,
            [googleId, avatarUrl, existing.id]
          );
          user = updated.rows[0];
        } else {
          const inserted = await client.query(
            `INSERT INTO public.users (name, phone, email, password_hash, google_id, avatar_url, last_login_at)
             VALUES ($1, '', $2, NULL, $3, $4, now())
             RETURNING id, name, phone, email, avatar_url`,
            [name, email, googleId, avatarUrl]
          );
          user = inserted.rows[0];
        }
      }

      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    await createSession(req, res, user.id);

    const nextParam = safeNext !== "/index.html#create" ? "&next=" + encodeURIComponent(safeNext.replace(/^\//, "")) : "";

    if (!user.phone) {
      return res.redirect(
        "/login.html?step=phone" + (linkedFromPassword ? "&linked=google" : "") + nextParam
      );
    }

    if (linkedFromPassword) {
      return res.redirect("/login.html?linked=google" + nextParam);
    }

    return res.redirect(safeNext);
  } catch (err) {
    console.error("Google callback error:", err && err.message ? err.message : err);
    return res.redirect("/login.html?error=google_failed");
  }
});

module.exports = router;
