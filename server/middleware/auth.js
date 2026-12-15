const rateLimit = require("express-rate-limit");
const { query } = require("../db");
const { hashSessionToken } = require("../utils/validation");

const SESSION_COOKIE_NAME = "rd_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS
  };
}

async function createSession(req, res, userId) {
  const { generateSessionToken } = require("../utils/validation");
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const userAgent = String(req.get("user-agent") || "").slice(0, 512);
  const ip = String(req.ip || "").slice(0, 128);

  await query(
    `INSERT INTO public.sessions (id, user_id, expires_at, user_agent, ip)
     VALUES ($1, $2, $3, $4, $5)`,
    [tokenHash, userId, expiresAt, userAgent, ip]
  );

  res.cookie(SESSION_COOKIE_NAME, rawToken, sessionCookieOptions());
}

async function destroySession(req, res) {
  const rawToken = req.cookies && req.cookies[SESSION_COOKIE_NAME];
  if (rawToken && typeof rawToken === "string") {
    const tokenHash = hashSessionToken(rawToken);
    await query("DELETE FROM public.sessions WHERE id = $1", [tokenHash]);
  }
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/"
  });
}

async function attachUser(req, res, next) {
  req.user = null;
  const rawToken = req.cookies && req.cookies[SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== "string" || rawToken.length < 32) {
    return next();
  }

  try {
    const tokenHash = hashSessionToken(rawToken);
    const result = await query(
      `SELECT u.id, u.name, u.email, u.phone, u.avatar_url,
              (u.password_hash IS NOT NULL) AS has_password,
              (u.google_id IS NOT NULL) AS google_linked,
              s.expires_at
       FROM public.sessions s
       JOIN public.users u ON u.id = s.user_id
       WHERE s.id = $1`,
      [tokenHash]
    );

    if (!result.rows.length) {
      return next();
    }

    const row = result.rows[0];
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await query("DELETE FROM public.sessions WHERE id = $1", [tokenHash]);
      res.clearCookie(SESSION_COOKIE_NAME, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/"
      });
      return next();
    }

    req.sessionTokenHash = tokenHash;
    req.user = {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone || "",
      avatar_url: row.avatar_url || null,
      needs_phone: !row.phone,
      has_password: Boolean(row.has_password),
      google_linked: Boolean(row.google_linked)
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required." });
  }
  return next();
}

function verifyCsrfOrigin(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();

  const host = req.get("host");
  if (!host) {
    return res.status(403).json({ error: "Invalid request host." });
  }

  const origin = req.get("origin");
  const referer = req.get("referer");
  const source = origin || referer;

  if (!source) {
    return res.status(403).json({ error: "Missing Origin header." });
  }

  try {
    const parsed = new URL(source);
    if (parsed.host !== host) {
      return res.status(403).json({ error: "Cross-origin request blocked." });
    }
    return next();
  } catch {
    return res.status(403).json({ error: "Invalid Origin header." });
  }
}

function createAuthRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many attempts. Please wait 15 minutes and try again." }
  });
}

module.exports = {
  SESSION_COOKIE_NAME,
  createSession,
  destroySession,
  attachUser,
  requireAuth,
  verifyCsrfOrigin,
  createAuthRateLimiter
};
