const { SLABS } = require("../config/pricing");

const VALID_RANGES = new Set(Object.keys(SLABS));
const VALID_MODES = new Set(["def", "cus"]);
const VALID_LS = new Set(["1", "1.15", "1.5", "2"]);
const VALID_TI = new Set(["y", "n"]);
const VALID_AL = new Set(["justify", "left", "center"]);
const VALID_FF = new Set([
  "'Times New Roman',Times,serif",
  "Arial,Helvetica,sans-serif",
  "Georgia,serif",
  "Verdana,sans-serif",
  "'Courier New',monospace"
]);
const VALID_FS = new Set(["11", "12", "13", "14"]);
const VALID_HS = new Set(["14", "16", "18", "22"]);
const VALID_HA = new Set(["center", "left"]);
const VALID_BD = new Set(["0", "1", "2", "3"]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_KEY_RE = /^f(?:[0-9]|1[0-9])$/;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

const DEFAULT_PAGES = [
  "Index",
  "List of figures",
  "List of tables",
  "Abstract",
  "Introduction",
  "Literature survey",
  "Project objectives",
  "Basic theory of the project topic",
  "Proposed design and working principle",
  "Expected output",
  "Conclusion",
  "References"
];

function isUuid(val) {
  return typeof val === "string" && UUID_RE.test(val);
}

function isImageKey(key) {
  return typeof key === "string" && IMAGE_KEY_RE.test(key);
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function validateDesign(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const ls = VALID_LS.has(String(src.ls || "")) ? String(src.ls) : "1.5";
  const ti = VALID_TI.has(String(src.ti || "")) ? String(src.ti) : "y";
  const al = VALID_AL.has(String(src.al || "")) ? String(src.al) : "justify";
  const ff = VALID_FF.has(String(src.ff || "")) ? String(src.ff) : "'Times New Roman',Times,serif";
  const fs = VALID_FS.has(String(src.fs || "")) ? String(src.fs) : "12";
  const hs = VALID_HS.has(String(src.hs || "")) ? String(src.hs) : "16";
  const ha = VALID_HA.has(String(src.ha || "")) ? String(src.ha) : "center";
  const bd = VALID_BD.has(String(src.bd || "")) ? String(src.bd) : "0";
  const hc = HEX_COLOR_RE.test(String(src.hc || "")) ? String(src.hc) : "#000000";
  const tc = HEX_COLOR_RE.test(String(src.tc || "")) ? String(src.tc) : "#000000";

  if (src.ls !== undefined && !VALID_LS.has(String(src.ls))) return { ok: false, error: "Invalid line spacing." };
  if (src.ti !== undefined && !VALID_TI.has(String(src.ti))) return { ok: false, error: "Invalid indent option." };
  if (src.al !== undefined && !VALID_AL.has(String(src.al))) return { ok: false, error: "Invalid text alignment." };
  if (src.ff !== undefined && !VALID_FF.has(String(src.ff))) return { ok: false, error: "Invalid font family." };
  if (src.fs !== undefined && !VALID_FS.has(String(src.fs))) return { ok: false, error: "Invalid text size." };
  if (src.hs !== undefined && !VALID_HS.has(String(src.hs))) return { ok: false, error: "Invalid heading size." };
  if (src.ha !== undefined && !VALID_HA.has(String(src.ha))) return { ok: false, error: "Invalid heading alignment." };
  if (src.bd !== undefined && !VALID_BD.has(String(src.bd))) return { ok: false, error: "Invalid border setting." };
  if (src.hc !== undefined && !HEX_COLOR_RE.test(String(src.hc))) return { ok: false, error: "Invalid heading colour." };
  if (src.tc !== undefined && !HEX_COLOR_RE.test(String(src.tc))) return { ok: false, error: "Invalid text colour." };

  return { ok: true, value: { ls, ti, al, ff, fs, hs, ha, bd, hc, tc } };
}

function validateReportState(raw, isUnlocked) {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "Invalid report state payload." };
  }

  let step = Number.isInteger(raw.step) ? raw.step : parseInt(raw.step, 10);
  if (!Number.isInteger(step) || step < 1 || step > 6) {
    return { ok: false, error: "Step must be an integer between 1 and 6." };
  }
  if (!isUnlocked && step > 3) {
    step = 3;
  }

  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (name.length > 160) {
    return { ok: false, error: "Project name must be 160 characters or fewer." };
  }

  const desc = typeof raw.desc === "string" ? raw.desc : "";
  if (desc.length > 2000) {
    return { ok: false, error: "Description must be 2000 characters or fewer." };
  }

  const range = typeof raw.range === "string" ? raw.range : "10-30";
  if (!VALID_RANGES.has(range)) {
    return { ok: false, error: "Invalid report length slab." };
  }

  const mode = typeof raw.mode === "string" ? raw.mode : "def";
  if (!VALID_MODES.has(mode)) {
    return { ok: false, error: "Invalid page mode." };
  }

  let pages;
  if (raw.pages === undefined) {
    pages = DEFAULT_PAGES.map((t) => ({ t, on: true }));
  } else {
    if (!Array.isArray(raw.pages) || raw.pages.length === 0 || raw.pages.length > 40) {
      return { ok: false, error: "Pages must contain between 1 and 40 items." };
    }
    pages = [];
    for (const item of raw.pages) {
      if (!isPlainObject(item) || typeof item.t !== "string") {
        return { ok: false, error: "Invalid page item." };
      }
      const t = item.t.trim();
      if (t.length === 0 || t.length > 120) {
        return { ok: false, error: "Page title must be between 1 and 120 characters." };
      }
      pages.push({ t, on: Boolean(item.on) });
    }
  }

  const figs = raw.figs === undefined ? 3 : Number(raw.figs);
  const tabs = raw.tabs === undefined ? 2 : Number(raw.tabs);
  if (!Number.isInteger(figs) || figs < 0 || figs > 20) {
    return { ok: false, error: "Figures count must be an integer between 0 and 20." };
  }
  if (!Number.isInteger(tabs) || tabs < 0 || tabs > 20) {
    return { ok: false, error: "Tables count must be an integer between 0 and 20." };
  }

  const res = {};
  if (raw.res !== undefined) {
    if (!isPlainObject(raw.res)) {
      return { ok: false, error: "Invalid results map." };
    }
    const keys = Object.keys(raw.res);
    if (keys.length > 60) {
      return { ok: false, error: "Too many result entries." };
    }
    for (const k of keys) {
      if (!/^(?:p\d+|t\d+)$/.test(k)) {
        return { ok: false, error: "Invalid result key." };
      }
      const val = raw.res[k];
      if (typeof val !== "string" || val.length > 50000) {
        return { ok: false, error: "Section or table content exceeds the allowed length." };
      }
      res[k] = val;
    }
  }

  const cap = {};
  if (raw.cap !== undefined) {
    if (!isPlainObject(raw.cap)) {
      return { ok: false, error: "Invalid captions map." };
    }
    const keys = Object.keys(raw.cap);
    if (keys.length > 40) {
      return { ok: false, error: "Too many caption entries." };
    }
    for (const k of keys) {
      if (!/^(?:f\d+|t\d+)$/.test(k)) {
        return { ok: false, error: "Invalid caption key." };
      }
      const val = raw.cap[k];
      if (typeof val !== "string" || val.length > 300) {
        return { ok: false, error: "Caption must be 300 characters or fewer." };
      }
      cap[k] = val;
    }
  }

  const designCheck = validateDesign(raw.d);
  if (!designCheck.ok) {
    return designCheck;
  }

  // Explicitly omit anim, sel, and img from stored JSON state
  return {
    ok: true,
    value: {
      step,
      name,
      desc,
      range,
      mode,
      pages,
      figs,
      tabs,
      res,
      cap,
      d: designCheck.value
    },
    title: name || "Untitled report"
  };
}

function detectImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0 || buf.length > MAX_IMAGE_BYTES) {
    return null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF: GIF87a or GIF89a
  if (
    buf.length >= 6 &&
    (buf.subarray(0, 6).toString("ascii") === "GIF87a" ||
      buf.subarray(0, 6).toString("ascii") === "GIF89a")
  ) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

module.exports = {
  isUuid,
  isImageKey,
  validateReportState,
  detectImageMime,
  MAX_IMAGE_BYTES
};
