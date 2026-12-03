"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const argon2 = require("argon2");


if (!process.env.REPORT_ENCRYPTION_KEY) throw new Error("Missing required environment variable: REPORT_ENCRYPTION_KEY");
const encryptionKey = Buffer.from(process.env.REPORT_ENCRYPTION_KEY, "base64");
if (encryptionKey.length !== 32) throw new Error("REPORT_ENCRYPTION_KEY must be base64 encoding of exactly 32 random bytes.");

// Embedded PostgreSQL-compatible database: no external PostgreSQL server required.
// The directory is local persistent storage and must never be committed to Git.
const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(__dirname, "data", "emmaus"));
let db;
let pool;
/* Database adapter is initialized before the HTTP listener starts. */
const createPoolAdapter = instance => ({
  async query(sql, params = []) {
    const result = await instance.query(sql, params);
    return { rows: result.rows || [], rowCount: result.affectedRows ?? (result.rows || []).length };
  },
  async end() { await instance.close(); }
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
app.use(express.json({ limit: "2mb", strict: true }));
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 6, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Terlalu banyak percobaan. Coba lagi setelah 15 menit." } });
const reportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Batas pengiriman sementara tercapai. Hubungi petugas perlindungan jika situasi mendesak." } });
const signupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Terlalu banyak percobaan pendaftaran. Coba lagi nanti." } });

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
  const { PGlite } = await import("@electric-sql/pglite");
  db = await PGlite.create(databasePath);
  pool = createPoolAdapter(db);
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(schema);
  const ownerUsername = cleanText(process.env.OWNER_ADMIN_USERNAME, 80);
  const ownerPassword = process.env.OWNER_ADMIN_PASSWORD || "";
  if (!/^[a-zA-Z0-9._-]{4,80}$/.test(ownerUsername) || ownerPassword.length < 14) {
    throw new Error("Set OWNER_ADMIN_USERNAME (4-80 characters) and OWNER_ADMIN_PASSWORD (minimum 14 characters).");
  }
  const ownerHash = await argon2.hash(ownerPassword, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await pool.query("INSERT INTO admin_users(username,password_hash) VALUES($1,$2) ON CONFLICT(username) DO NOTHING", [ownerUsername, ownerHash]);
  await pool.query("INSERT INTO companion_reviewers(username,password_hash) VALUES($1,$2) ON CONFLICT(username) DO NOTHING", [ownerUsername, ownerHash]);
  await pool.query("DELETE FROM admin_sessions WHERE expires_at < NOW()");
  await pool.query("DELETE FROM companion_reviewer_sessions WHERE expires_at < NOW()");
  await pool.query("DELETE FROM safeguarding_reports WHERE created_at < NOW() - INTERVAL '30 days'");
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

app.post("/api/portal/login", loginLimiter, async (req, res, next) => {
  try {
    const username = cleanText(req.body?.username, 80);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const a = await pool.query("SELECT id,username,password_hash FROM admin_users WHERE username=$1 AND active=TRUE", [username]);
    const r = await pool.query("SELECT id,username,password_hash FROM companion_reviewers WHERE username=$1 AND active=TRUE", [username]);
    const reportUser = a.rows[0], reviewer = r.rows[0];
    const validReport = reportUser ? await argon2.verify(reportUser.password_hash, password).catch(() => false) : false;
    const validReviewer = reviewer ? await argon2.verify(reviewer.password_hash, password).catch(() => false) : false;
    if (!validReport || !validReviewer) return res.status(401).json({ error: "Username atau password pemilik tidak sesuai." });
    const reportToken = crypto.randomBytes(32).toString("base64url");
    const reviewerToken = crypto.randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO admin_sessions(admin_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '8 hours')", [reportUser.id, tokenHash(reportToken)]);
    await pool.query("INSERT INTO companion_reviewer_sessions(reviewer_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '8 hours')", [reviewer.id, tokenHash(reviewerToken)]);
    await pool.query("UPDATE admin_users SET last_login_at=NOW() WHERE id=$1", [reportUser.id]);
    await pool.query("UPDATE companion_reviewers SET last_login_at=NOW() WHERE id=$1", [reviewer.id]);
    await audit(reportUser.id, "PORTAL_LOGIN");
    await reviewerAudit(reviewer.id, null, "PORTAL_LOGIN");
    res.json({ username, reportToken, reviewerToken, expiresIn: 28800 });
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
    const owner = await pool.query("SELECT username FROM admin_users WHERE id=$1", [req.admin.admin_id]);
    await pool.query("UPDATE companion_reviewers SET password_hash=$1 WHERE username=$2", [hash, owner.rows[0].username]);
    await pool.query("DELETE FROM admin_sessions WHERE admin_id=$1 AND id<>$2", [req.admin.admin_id, req.admin.session_id]);
    await pool.query("DELETE FROM companion_reviewer_sessions WHERE reviewer_id=(SELECT id FROM companion_reviewers WHERE username=$1)", [owner.rows[0].username]);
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


async function companionAuth(req,res,next) {
  try {
    const token=(req.get("authorization")||"").replace(/^Bearer /,"");
    if(!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return res.status(401).json({error:"Silakan masuk ke akun pendamping."});
    const result=await pool.query("SELECT s.id AS session_id,c.id,c.username,c.verification_status,c.presence FROM companion_sessions s JOIN companion_accounts c ON c.id=s.companion_id WHERE s.token_hash=$1 AND s.expires_at>NOW()",[tokenHash(token)]);
    if(!result.rowCount) return res.status(401).json({error:"Sesi akun pendamping berakhir."});
    if(result.rows[0].verification_status!=="VERIFIED") return res.status(403).json({error:"Akun belum terverifikasi. Status tetap PENDING."});
    req.companion=result.rows[0];req.companionToken=token;next();
  } catch(e){next(e)}
}
async function reviewerAuth(req,res,next) {
  try {
    const token=(req.get("authorization")||"").replace(/^Bearer /,"");
    if(!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return res.status(401).json({error:"Sesi admin aplikasi tidak valid."});
    const result=await pool.query("SELECT s.id AS session_id,r.id AS reviewer_id,r.username FROM companion_reviewer_sessions s JOIN companion_reviewers r ON r.id=s.reviewer_id WHERE s.token_hash=$1 AND s.expires_at>NOW() AND r.active=TRUE",[tokenHash(token)]);
    if(!result.rowCount) return res.status(401).json({error:"Sesi admin aplikasi berakhir."});
    req.reviewer=result.rows[0];next();
  }catch(e){next(e)}
}
async function reviewerAudit(reviewerId,companionId,action){await pool.query("INSERT INTO companion_review_audit(reviewer_id,companion_id,action) VALUES($1,$2,$3)",[reviewerId,companionId,action])}

app.post("/api/companions/register",signupLimiter,async(req,res,next)=>{
  try{
    const role=cleanText(req.body?.role,30),username=cleanText(req.body?.username,80).toLowerCase(),password=typeof req.body?.password==="string"?req.body.password:"";
    const fullName=cleanText(req.body?.fullName,120),displayName=cleanText(req.body?.displayName,80),diocese=cleanText(req.body?.diocese,120),parish=cleanText(req.body?.parish,120),formation=cleanText(req.body?.formationLeader,120),ministry=cleanText(req.body?.ministry,1000),verifier=cleanText(req.body?.verifierContact,180),date=cleanText(req.body?.ordinationDate,10);
    if(!["Katekis awam","Frater / Suster","Imam"].includes(role)||!/^[a-z0-9._-]{4,80}$/.test(username)||password.length<12||password.length>200||fullName.length<3||displayName.length<2||diocese.length<2||parish.length<2||verifier.length<5||ministry.length<2||(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))||(role==="Imam"&&!date)) return res.status(400).json({error:"Periksa kembali data. Username minimal 4 karakter, password minimal 12 karakter, dan data gerejawi wajib lengkap."});
    const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:2,parallelism:1});
    const result=await pool.query("INSERT INTO companion_accounts(username,password_hash,role,full_name,display_name,diocese,parish,ordination_date,formation_leader,ministry,verifier_contact) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING verification_status,created_at",[username,hash,role,fullName,displayName,diocese,parish,date||null,formation,ministry,verifier]);
    res.status(201).json({status:result.rows[0].verification_status,message:"Pendaftaran diterima. Status PENDING sampai admin aplikasi memverifikasi identitas gerejawi. Akun belum dapat ONLINE.",createdAt:result.rows[0].created_at});
  }catch(e){if(e.code==="23505")return res.status(409).json({error:"Username sudah digunakan. Pilih username lain."});next(e)}
});
app.post("/api/companions/login",loginLimiter,async(req,res,next)=>{
  try{
    const username=cleanText(req.body?.username,80).toLowerCase(),password=typeof req.body?.password==="string"?req.body.password:"";
    const result=await pool.query("SELECT id,username,password_hash,verification_status,presence,display_name FROM companion_accounts WHERE username=$1",[username]);
    const user=result.rows[0],valid=user?await argon2.verify(user.password_hash,password).catch(()=>false):false;
    if(!user||!valid)return res.status(401).json({error:"Username atau password tidak sesuai."});
    if(user.verification_status==="PENDING")return res.status(403).json({status:"PENDING",error:"Pendaftaran masih menunggu verifikasi admin. Akun belum dapat ONLINE."});
    if(user.verification_status==="REJECTED")return res.status(403).json({status:"REJECTED",error:"Pendaftaran belum disetujui. Hubungi sekretariat gerejawi."});
    const token=crypto.randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO companion_sessions(companion_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '12 hours')",[user.id,tokenHash(token)]);
    res.json({token,username:user.username,displayName:user.display_name,presence:user.presence,verificationStatus:user.verification_status,expiresIn:43200});
  }catch(e){next(e)}
});
app.get("/api/companions/me",companionAuth,async(req,res,next)=>{
  try{const r=await pool.query("SELECT username,role,display_name,verification_status,presence FROM companion_accounts WHERE id=$1",[req.companion.id]);res.json(r.rows[0])}catch(e){next(e)}
});
app.patch("/api/companions/me/presence",companionAuth,async(req,res,next)=>{
  try{
    const presence=cleanText(req.body?.presence,10);
    if(!["ONLINE","OFFLINE"].includes(presence))return res.status(400).json({error:"Status kehadiran tidak valid."});
    const r=await pool.query("UPDATE companion_accounts SET presence=$1,updated_at=NOW() WHERE id=$2 AND verification_status='VERIFIED' RETURNING presence",[presence,req.companion.id]);
    if(!r.rowCount)return res.status(403).json({error:"Hanya pendamping terverifikasi yang dapat mengubah status."});
    res.json({presence:r.rows[0].presence});
  }catch(e){next(e)}
});
app.post("/api/companions/logout",companionAuth,async(req,res,next)=>{
  try{await pool.query("DELETE FROM companion_sessions WHERE token_hash=$1",[tokenHash(req.companionToken)]);res.json({ok:true})}catch(e){next(e)}
});
app.get("/api/companions",async(_req,res,next)=>{
  try{await pool.query("UPDATE companion_accounts SET presence='OFFLINE' WHERE presence='ONLINE' AND updated_at < NOW()-INTERVAL '35 seconds'");const r=await pool.query("SELECT id,role,display_name AS name,diocese,parish,ministry,presence FROM companion_accounts WHERE verification_status='VERIFIED' ORDER BY CASE presence WHEN 'ONLINE' THEN 0 ELSE 1 END,display_name");res.json({companions:r.rows.map(p=>({...p,presence:[...liveRooms.values()].some(room=>room.companionId===p.id&&room.expiresAt>Date.now())?"BUSY":p.presence}))})}catch(e){next(e)}
});

app.post("/api/reviewers/login",loginLimiter,async(req,res,next)=>{
  try{
    const username=cleanText(req.body?.username,80),password=typeof req.body?.password==="string"?req.body.password:"";
    const result=await pool.query("SELECT id,username,password_hash FROM companion_reviewers WHERE username=$1 AND active=TRUE",[username]);
    const reviewer=result.rows[0],valid=reviewer?await argon2.verify(reviewer.password_hash,password).catch(()=>false):false;
    if(!reviewer||!valid)return res.status(401).json({error:"Akun admin aplikasi tidak valid."});
    const token=crypto.randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO companion_reviewer_sessions(reviewer_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '8 hours')",[reviewer.id,tokenHash(token)]);
    await pool.query("UPDATE companion_reviewers SET last_login_at=NOW() WHERE id=$1",[reviewer.id]);
    await reviewerAudit(reviewer.id,null,"LOGIN");
    res.json({token,username:reviewer.username,expiresIn:28800});
  }catch(e){next(e)}
});
app.get("/api/reviewers/me",reviewerAuth,(req,res)=>res.json({username:req.reviewer.username}));
app.post("/api/reviewers/logout",reviewerAuth,async(req,res,next)=>{
  try{await pool.query("DELETE FROM companion_reviewer_sessions WHERE id=$1",[req.reviewer.session_id]);await reviewerAudit(req.reviewer.reviewer_id,null,"LOGOUT");res.json({ok:true})}catch(e){next(e)}
});
app.get("/api/reviewers/companions",reviewerAuth,async(req,res,next)=>{
  try{
    const status=cleanText(req.query.status,20),filter=["PENDING","VERIFIED","REJECTED"].includes(status)?status:"PENDING";
    const r=await pool.query("SELECT id,username,role,full_name,display_name,diocese,parish,ordination_date,formation_leader,ministry,verifier_contact,verification_status,presence,created_at FROM companion_accounts WHERE verification_status=$1 ORDER BY created_at ASC",[filter]);
    await reviewerAudit(req.reviewer.reviewer_id,null,"LIST_"+filter);res.json({companions:r.rows});
  }catch(e){next(e)}
});
app.patch("/api/reviewers/companions/:id/status",reviewerAuth,async(req,res,next)=>{
  try{
    const status=cleanText(req.body?.status,20),id=Number(req.params.id),note=cleanText(req.body?.note,500);
    if(!Number.isSafeInteger(id)||id<1||!["VERIFIED","REJECTED","PENDING"].includes(status))return res.status(400).json({error:"Keputusan verifikasi tidak valid."});
    const r=await pool.query("UPDATE companion_accounts SET verification_status=$1,reviewer_note=$2,verified_at=CASE WHEN $1='VERIFIED' THEN NOW() ELSE NULL END,verified_by=CASE WHEN $1='VERIFIED' THEN $3 ELSE NULL END,presence=CASE WHEN $1='VERIFIED' THEN presence ELSE 'OFFLINE' END,updated_at=NOW() WHERE id=$4 RETURNING id,verification_status,presence",[status,note||null,req.reviewer.reviewer_id,id]);
    if(!r.rowCount)return res.status(404).json({error:"Pendaftaran tidak ditemukan."});
    await pool.query("DELETE FROM companion_sessions WHERE companion_id=$1",[id]);
    await reviewerAudit(req.reviewer.reviewer_id,id,"STATUS_"+status);res.json({ok:true,...r.rows[0]});
  }catch(e){next(e)}
});
app.get("/api/reviewers/audit",reviewerAuth,async(req,res,next)=>{
  try{const r=await pool.query("SELECT a.action,a.created_at,a.companion_id,u.username FROM companion_review_audit a LEFT JOIN companion_reviewers u ON u.id=a.reviewer_id ORDER BY a.created_at DESC LIMIT 100");res.json({events:r.rows})}catch(e){next(e)}
});



// Live-only WebRTC signaling. Conversation text/audio never enters this server or PGlite.
const liveRooms = new Map();
const LIVE_SESSION_MS = 45 * 60 * 1000;
const LIVE_SIGNAL_TTL_MS = 90 * 1000;
function roomFor(id){const room=liveRooms.get(String(id));if(!room||room.expiresAt<=Date.now()){if(room)liveRooms.delete(String(id));return null;}return room;}
function roomSide(req,room){
 const token=(req.get("authorization")||"").replace(/^Bearer /,"");
 if(room.storyTokenHash===tokenHash(token))return "STORYTELLER";
 if(room.companionTokenHash===tokenHash(token))return "COMPANION";
 return "";
}
app.post("/api/chats",async(req,res,next)=>{
 try{
  const companionId=Number(req.body?.companionId),topic=cleanText(req.body?.topic,180);
  if(!Number.isSafeInteger(companionId)||companionId<1)return res.status(400).json({error:"Pendamping tidak valid."});
  const companion=await pool.query("SELECT id FROM companion_accounts WHERE id=$1 AND verification_status='VERIFIED' AND presence='ONLINE'",[companionId]);
  if(!companion.rowCount)return res.status(409).json({error:"Pendamping sedang tidak tersedia."});
  if([...liveRooms.values()].some(room=>room.companionId===companionId&&room.expiresAt>Date.now()))return res.status(409).json({error:"Pendamping sedang melayani pencerita lain."});
  const id=crypto.randomUUID(),storyToken=crypto.randomBytes(32).toString("base64url"),expiresAt=Date.now()+LIVE_SESSION_MS;
  liveRooms.set(id,{id,companionId,topic,storyTokenHash:tokenHash(storyToken),companionTokenHash:null,signals:[],nextSignal:1,expiresAt,createdAt:Date.now(),joined:false});
  res.status(201).json({chatId:id,token:storyToken,expiresAt:new Date(expiresAt).toISOString(),expiresIn:2700,mode:"LIVE_P2P"});
 }catch(e){next(e)}
});
app.get("/api/companions/chats",companionAuth,async(req,res,next)=>{
 try{
  const rooms=[...liveRooms.values()].filter(r=>r.companionId===req.companion.id&&r.expiresAt>Date.now()&&!r.joined).map(r=>({id:r.id,topic:r.topic,created_at:new Date(r.createdAt).toISOString(),mode:"LIVE_P2P"}));
  res.json({chats:rooms});
 }catch(e){next(e)}
});
app.post("/api/chats/:id/join",companionAuth,async(req,res,next)=>{
 try{
  const room=roomFor(req.params.id);
  if(!room||room.companionId!==req.companion.id)return res.status(404).json({error:"Panggilan tidak ditemukan atau sudah berakhir."});
  if(room.joined)return res.status(409).json({error:"Pendamping lain sudah bergabung."});
  room.joined=true;room.companionTokenHash=tokenHash(req.companionToken);
  res.json({chatId:room.id,token:req.companionToken,expiresAt:new Date(room.expiresAt).toISOString(),mode:"LIVE_P2P"});
 }catch(e){next(e)}
});
app.route("/api/chats/:id/signals")
 .get((req,res)=>{const room=roomFor(req.params.id);if(!room)return res.status(410).json({error:"Panggilan telah berakhir."});const side=roomSide(req,room);if(!side)return res.status(403).json({error:"Akses panggilan ditolak."});const after=Math.max(0,Number(req.query.after)||0);res.json({signals:room.signals.filter(x=>x.id>after&&x.to===side),expiresAt:new Date(room.expiresAt).toISOString()});})
 .post((req,res)=>{const room=roomFor(req.params.id);if(!room)return res.status(410).json({error:"Panggilan telah berakhir."});const side=roomSide(req,room);if(!side)return res.status(403).json({error:"Akses panggilan ditolak."});const type=cleanText(req.body?.type,12);if(!["OFFER","ANSWER","ICE","END"].includes(type))return res.status(400).json({error:"Sinyal tidak valid."});if(type==="OFFER"&&side!=="STORYTELLER"||type==="ANSWER"&&side!=="COMPANION")return res.status(403).json({error:"Peran pengirim sinyal tidak sesuai."});const payload=req.body?.payload;if(type!=="END"&&(!payload||typeof payload!=="object"||JSON.stringify(payload).length>16000))return res.status(400).json({error:"Data koneksi tidak valid."});const signal={id:room.nextSignal++,from:side,to:side==="STORYTELLER"?"COMPANION":"STORYTELLER",type,payload:type==="END"?null:payload,createdAt:Date.now()};room.signals.push(signal);room.signals=room.signals.filter(x=>x.createdAt>Date.now()-LIVE_SIGNAL_TTL_MS);if(type==="END")liveRooms.delete(room.id);res.status(202).json({accepted:true,id:signal.id});});
app.post("/api/chats/:id/heartbeat",(req,res)=>{const room=roomFor(req.params.id);if(!room)return res.status(410).json({error:"Panggilan telah berakhir."});if(!roomSide(req,room))return res.status(403).json({error:"Akses panggilan ditolak."});room.expiresAt=Math.min(room.createdAt+LIVE_SESSION_MS,Math.max(room.expiresAt,Date.now()+15000));res.json({ok:true,expiresAt:new Date(room.expiresAt).toISOString()});});

app.use((err, _req, res, _next) => {
  // Never log request bodies, report content, passwords, tokens, or encryption material.
  console.error("Request failed:", err && err.message ? err.message : "unknown error");
  if (res.headersSent) return;
  if (err.message === "Origin not allowed") return res.status(403).json({ error: "Origin tidak diizinkan." });
  res.status(500).json({ error: "Terjadi kesalahan server. Silakan coba kembali." });
});

setInterval(()=>{const now=Date.now();for(const [id,room] of liveRooms){if(room.expiresAt<=now)liveRooms.delete(id);else room.signals=room.signals.filter(x=>x.createdAt>now-LIVE_SIGNAL_TTL_MS)}},5000).unref();

const port = Number(process.env.PORT || 10000);
initialize().then(() => app.listen(port, "0.0.0.0", () => console.log("EMMAUS report API listening on " + port)))
  .catch(error => { console.error("Startup failed:", error.message); process.exit(1); });

const reportCleanup = setInterval(() => {
  pool.query("UPDATE chat_sessions SET status='EXPIRED',ended_at=NOW() WHERE status='ACTIVE' AND expires_at<=NOW()")
    .then(() => pool.query("DELETE FROM chat_messages WHERE chat_id IN (SELECT id FROM chat_sessions WHERE status IN ('EXPIRED','ENDED'))"))
    .catch(error => console.error("Chat cleanup failed:", error.message));
  pool.query("DELETE FROM safeguarding_reports WHERE created_at < NOW() - INTERVAL '30 days'")
    .catch(error => console.error("Scheduled report cleanup failed:", error.message));
}, 60 * 1000);
reportCleanup.unref();

process.on("SIGTERM", async () => { await pool.end(); process.exit(0); });
