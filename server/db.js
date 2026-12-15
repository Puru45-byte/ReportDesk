const { Pool } = require("pg");

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  throw new Error("DATABASE_URL is missing in .env");
}

if (!/^postgres(ql)?:\/\//i.test(rawUrl)) {
  throw new Error("Unsupported DATABASE_URL scheme. Expected postgresql:// or postgres://");
}

const isLocal = /@(?:localhost|127\.0\.0\.1)(?::|\/)/i.test(rawUrl);

const pool = new Pool({
  connectionString: rawUrl,
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on("error", (err) => {
  console.error("Unexpected Postgres pool error:", err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

module.exports = { pool, query };
