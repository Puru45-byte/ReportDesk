const crypto = require("crypto");
const argon2 = require("argon2");

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function validateName(raw) {
  const name = String(raw || "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "Full name must be between 2 and 80 characters." };
  }
  return { ok: true, value: name };
}

function validateIndianPhone(raw) {
  const cleaned = String(raw || "").trim().replace(/[\s\-()]/g, "");
  const match = cleaned.match(/^(?:\+91|0)?([6-9]\d{9})$/);
  if (!match) {
    return {
      ok: false,
      error: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9."
    };
  }
  return { ok: true, value: match[1] };
}

function validateEmail(raw) {
  const email = normalizeEmail(raw);
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  return { ok: true, value: email };
}

function validatePassword(raw) {
  const password = typeof raw === "string" ? raw : "";
  if (password.length < 8 || password.length > 72) {
    return { ok: false, error: "Password must be between 8 and 72 characters." };
  }
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return {
      ok: false,
      error: "Password must include at least one letter and one number."
    };
  }
  return { ok: true, value: password };
}

async function hashPassword(password) {
  return argon2.hash(password, { type: argon2.argon2id });
}

async function verifyPassword(hash, password) {
  if (!hash) return false;
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

function generateSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

module.exports = {
  normalizeEmail,
  validateName,
  validateIndianPhone,
  validateEmail,
  validatePassword,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken
};
