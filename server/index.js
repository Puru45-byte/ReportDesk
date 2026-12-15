require("dotenv").config();

const path = require("path");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");

if (!process.env.DATABASE_URL) {
  console.error("Fatal: DATABASE_URL is required in .env");
  process.exit(1);
}
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
  console.error("Fatal: SESSION_SECRET (at least 16 chars) is required in .env");
  process.exit(1);
}

const { pool } = require("./db");
const { verifyCsrfOrigin } = require("./middleware/auth");
const authRoutes = require("./routes/auth");
const accountRoutes = require("./routes/account");
const reportRoutes = require("./routes/reports");
const { router: paymentRoutes, webhookHandler } = require("./routes/payments");
const contactRoutes = require("./routes/contact");

const app = express();
app.set("trust proxy", 1);
const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = path.resolve(__dirname, "..");

const rzpKeyPrefix = String(process.env.RAZORPAY_KEY_ID || "");
const rzpMode = rzpKeyPrefix.startsWith("rzp_test_")
  ? "TEST"
  : rzpKeyPrefix.startsWith("rzp_live_")
    ? "LIVE"
    : "NOT CONFIGURED";
console.log("Razorpay mode: " + rzpMode);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "https://checkout.razorpay.com", "'sha256-0t0hCPEmf2dgwlcZf3MuRR1Q/yaQ1GAP83Qfm86IHgo='"],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'", "https://api.razorpay.com", "https://lumberjack.razorpay.com"],
        frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"]
      }
    }
  })
);

const allowedOrigins = new Set(
  [
    process.env.APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    `http://localhost:${PORT}`
  ]
    .filter(Boolean)
    .map((u) => u.replace(/\/+$/, ""))
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin.replace(/\/+$/, ""))) {
        return callback(null, true);
      }
      return callback(new Error("CORS not allowed"));
    },
    credentials: true
  })
);

// Mount Razorpay webhook BEFORE express.json(), CSRF origin checks, and strict rate limiters
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  webhookHandler
);

app.use(cookieParser());
app.use(verifyCsrfOrigin);

// Reports routes handle their own 1mb JSON / 3mb raw image limits
app.use("/api/reports", reportRoutes);

app.use(express.json({ limit: "16kb" }));

app.use("/api/auth", authRoutes);
app.use("/api", accountRoutes);
app.use("/api", paymentRoutes);
app.use("/api", contactRoutes);

// Serve only the public frontend folders and explicit HTML pages so server/, .env, and .git stay unreachable
app.use("/css", express.static(path.join(ROOT_DIR, "css")));
app.use("/js", express.static(path.join(ROOT_DIR, "js")));
app.use("/vendor", express.static(path.join(ROOT_DIR, "vendor")));
app.use("/fonts", express.static(path.join(ROOT_DIR, "fonts")));
app.use("/demo", express.static(path.join(ROOT_DIR, "demo")));

const PUBLIC_PAGES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/favicon.png": "favicon.png",
  "/favicon.ico": "favicon.png",
  "/about": "about.html",
  "/about.html": "about.html",
  "/login.html": "login.html",
  "/register.html": "register.html",
  "/forgot-password.html": "forgot-password.html",
  "/terms": "terms.html",
  "/terms.html": "terms.html",
  "/privacy": "privacy.html",
  "/privacy.html": "privacy.html",
  "/cookies": "cookies.html",
  "/cookies.html": "cookies.html",
  "/help": "help.html",
  "/help.html": "help.html",
  "/contact": "contact.html",
  "/contact.html": "contact.html",
  "/reports.html": "reports.html",
  "/orders.html": "orders.html",
  "/account.html": "account.html"
};

Object.entries(PUBLIC_PAGES).forEach(([routePath, fileName]) => {
  app.get(routePath, (req, res) => {
    res.sendFile(path.join(ROOT_DIR, fileName));
  });
});

app.use("/server", (req, res) => {
  res.status(404).send("Not found");
});

app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});

app.use((err, req, res, next) => {
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large." });
  }
  if (err && err.message === "CORS not allowed") {
    return res.status(403).json({ error: "Cross-origin request blocked." });
  }
  console.error("Server error:", err && err.message ? err.message : err);
  if (req.path.startsWith("/api/")) {
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
  return res.status(500).send("Something went wrong.");
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`ReportDesk server running at http://localhost:${PORT}`);
  });

  function shutdown() {
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = app;
