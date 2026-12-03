"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const argon2 = require("argon2");
const { Pool } = require("pg");

const required = ["DATABASE_URL", "REPORT_ENCRYPTION_KEY"];
for (const name of required) if (!process.env[name]) throw new Error("Missing required environment variable: " + name);

const encryptionKey = Buffer.from(process.env.REPORT_ENCRYPTION_KEY, "base64");
if (encryptionKey.length !== 32) throw new Error("REPORT_ENCRYPTION_KEY must be base64 encoding of exactly 32 random bytes.");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === "require" ? { rejectUnauthorized: false } : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }));
const allowedOrigins = new Set((process.env.CORS_ORIGINS || "null").split(",").map(x => x.trim()).filter(Boolean));
app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.has(origin)) return cb(null, true);
    return cb(new Error("Origin not allowed"));
  },
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 600
}));
app.use(express.json({ limit: "12kb", strict: true }));
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 6, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." } });
const reportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Batas pengiriman sementara tercapai. Hubungi petugas perlindungan jika situasi mendesak." } });

function encryptObject(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), ciphertext.toString("base64")].join(".");
}
function decryptObject(value) {
  const [ivText, tagText, dataText] = value.split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey, Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(dataText, "base64")), decipher.final()]).toString("utf8"));
}
function tokenHash(token) { return crypto.createHash("sha256").update(token).digest("hex"); }
function cleanText(value, max) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function makeRef() { return "EM-" + crypto.randomBytes(7).toString("hex").toUpperCase(); }

async function audit(adminId, action, reportRef = null) {
  await pool.query("INSERT INTO admin_audit_log(admin_id, action, report_ref) VALUES($1,$2,$3)", [adminId, action, reportRef]);
}
async function auth(req, res, next) {
  try {
    const header = req.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return res.status(401).json({ error: "Sesi admin tidak valid." });
    const result = await pool.query(
      "SELECT s.id AS session_id, u.id AS admin_id, u.username FROM admin_sessions s JOIN admin_users u ON u.id=s.admin_id WHERE s.token_hash=$1 AND s.expires_at>NOW() AND u.active=TRUE",
      [tokenHash(token)]
    );
    if (!result.rowCount) return res.status(401).json({ error: "Sesi berakhir. Silakan masuk kembali." });
    req.admin = result.rows[0];
    req.sessionToken = token;
    next();
  } catch (e) { next(e); }
}

async function initialize() {
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(schema);
  for (let i = 1; i <= 3; i++) {
    const username = cleanText(process.env["ADMIN" + i + "_USERNAME"], 80);
    const password = process.env["ADMIN" + i + "_PASSWORD"] || "";
    if (!username || password.length < 14) throw new Error("ADMIN" + i + " username and password (minimum 14 characters) must be configured.");
    const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    await pool.query("INSERT INTO admin_users(username,password_hash) VALUES($1,$2) ON CONFLICT(username) DO NOTHING", [username, hash]);
  }
  await pool.query("DELETE FROM admin_sessions WHERE expires_at < NOW()");
}

app.get("/health", async (_req, res) => {
  try { await pool.query("SELECT 1"); res.json({ ok: true, service: "emmaus-report-api" }); }
  catch { res.status(503).json({ ok: false }); }
});

app.post("/api/reports", reportLimiter, async (req, res, next) => {
  try {
    const priest = cleanText(req.body?.priest, 120);
    const topic = cleanText(req.body?.topic, 180);
    const chronology = cleanText(req.body?.chronology, 3000);
    const happenedAt = cleanText(req.body?.happenedAt, 40);
    if (req.body?.website) return res.status(202).json({ accepted: true });
    if (req.body?.consent !== true || priest.length < 2 || topic.length < 2 || chronology.length < 20 || !Number.isFinite(Date.parse(happenedAt))) {
      return res.status(400).json({ error: "Data laporan belum lengkap atau persetujuan belum diberikan." });
    }
    const payload = { priest, topic, chronology, happenedAt: new Date(happenedAt).toISOString() };
    const publicRef = makeRef();
    await pool.query("INSERT INTO safeguarding_reports(public_ref,encrypted_payload) VALUES($1,$2)", [publicRef, encryptObject(payload)]);
    res.status(201).json({ accepted: true, reference: publicRef, message: "Laporan diterima. Simpan nomor referensi ini." });
  } catch (e) { next(e); }
});

app.post("/api/admin/login", loginLimiter, async (req, res, next) => {
  try {
    const username = cleanText(req.body?.username, 80);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const result = await pool.query("SELECT id,username,password_hash FROM admin_users WHERE username=$1 AND active=TRUE", [username]);
    const user = result.rows[0];
    const valid = user ? await argon2.verify(user.password_hash, password).catch(() => false) : await argon2.verify("$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$YW5kZG9ub3R1c2V0aGlz", password).catch(() => false);
    if (!user || !valid) return res.status(401).json({ error: "Username atau password tidak sesuai." });
    const token = crypto.randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO admin_sessions(admin_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '8 hours')", [user.id, tokenHash(token)]);
    await pool.query("UPDATE admin_users SET last_login_at=NOW() WHERE id=$1", [user.id]);
    await audit(user.id, "LOGIN");
    res.json({ token, username: user.username, expiresIn: 28800 });
  } catch (e) { next(e); }
});

app.post("/api/admin/logout", auth, async (req, res, next) => {
  try {
    await pool.query("DELETE FROM admin_sessions WHERE id=$1", [req.admin.session_id]);
    await audit(req.admin.admin_id, "LOGOUT");
    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.get("/api/admin/me", auth, (req, res) => res.json({ username: req.admin.username }));

app.post("/api/admin/password", auth, async (req, res, next) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (newPassword.length < 14 || newPassword.length > 200) return res.status(400).json({ error: "Password baru minimal 14 karakter." });
    const result = await pool.query("SELECT password_hash FROM admin_users WHERE id=$1", [req.admin.admin_id]);
    if (!result.rowCount || !(await argon2.verify(result.rows[0].password_hash, currentPassword).catch(() => false))) {
      return res.status(401).json({ error: "Password saat ini tidak sesuai." });
    }
    const hash = await argon2.hash(newPassword, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
    await pool.query("UPDATE admin_users SET password_hash=$1 WHERE id=$2", [hash, req.admin.admin_id]);
    await pool.query("DELETE FROM admin_sessions WHERE admin_id=$1 AND id<>$2", [req.admin.admin_id, req.admin.session_id]);
    await audit(req.admin.admin_id, "PASSWORD_CHANGED");
    res.json({ ok: true, message: "Password berhasil diperbarui." });
  } catch (e) { next(e); }
});


app.get("/api/admin/reports", auth, async (req, res, next) => {
  try {
    const status = cleanText(req.query.status, 24);
    const values = [];
    let where = "";
    if (["BARU", "DITINJAU", "DITINDAKLANJUTI", "SELESAI"].includes(status)) { values.push(status); where = "WHERE status=$1"; }
    const rows = await pool.query(
      "SELECT public_ref,status,created_at,updated_at,encrypted_payload FROM safeguarding_reports " + where + " ORDER BY created_at DESC LIMIT 200",
      values
    );
    await audit(req.admin.admin_id, "LIST_REPORTS");
    res.json({ reports: rows.rows.map(row => ({ reference: row.public_ref, status: row.status, createdAt: row.created_at, updatedAt: row.updated_at, ...decryptObject(row.encrypted_payload) })) });
  } catch (e) { next(e); }
});

app.patch("/api/admin/reports/:reference/status", auth, async (req, res, next) => {
  try {
    const status = cleanText(req.body?.status, 24);
    if (!["BARU", "DITINJAU", "DITINDAKLANJUTI", "SELESAI"].includes(status)) return res.status(400).json({ error: "Status tidak valid." });
    const result = await pool.query("UPDATE safeguarding_reports SET status=$1,updated_at=NOW() WHERE public_ref=$2 RETURNING public_ref", [status, cleanText(req.params.reference, 24)]);
    if (!result.rowCount) return res.status(404).json({ error: "Laporan tidak ditemukan." });
    await audit(req.admin.admin_id, "STATUS_" + status, result.rows[0].public_ref);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.get("/api/admin/audit", auth, async (req, res, next) => {
  try {
    const rows = await pool.query("SELECT a.action,a.report_ref,a.created_at,u.username FROM admin_audit_log a LEFT JOIN admin_users u ON u.id=a.admin_id ORDER BY a.created_at DESC LIMIT 100");
    await audit(req.admin.admin_id, "VIEW_AUDIT");
    res.json({ events: rows.rows });
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  // Never log request bodies, report content, passwords, tokens, or encryption material.
  console.error("Request failed:", err && err.message ? err.message : "unknown error");
  if (res.headersSent) return;
  if (err.message === "Origin not allowed") return res.status(403).json({ error: "Origin tidak diizinkan." });
  res.status(500).json({ error: "Terjadi kesalahan server. Silakan coba kembali." });
});

const port = Number(process.env.PORT || 10000);
initialize().then(() => app.listen(port, "0.0.0.0", () => console.log("EMMAUS report API listening on " + port)))
  .catch(error => { console.error("Startup failed:", error.message); process.exit(1); });

process.on("SIGTERM", async () => { await pool.end(); process.exit(0); });
