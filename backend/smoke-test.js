"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function main() {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "emmaus-db-test-"));
  const db = await PGlite.create(dir);
  try {
    const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
    await db.exec(schema);
    const tables = await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'");
    const required = ["admin_users","admin_sessions","safeguarding_reports","admin_audit_log","companion_accounts","companion_sessions","companion_reviewers","companion_reviewer_sessions","companion_review_audit","chat_sessions","chat_messages"];
    const found = new Set(tables.rows.map(row => row.table_name));
    const missing = required.filter(name => !found.has(name));
    if (missing.length) throw new Error("Missing tables: " + missing.join(", "));
    const pending = await db.query(
      "INSERT INTO companion_accounts(username,password_hash,role,full_name,display_name,diocese,parish,verifier_contact) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING verification_status,presence",
      ["test-companion","not-a-real-password-hash","Katekis awam","Test Person","Test","Test Diocese","Test Parish","test@example.invalid"]
    );
    if (pending.rows[0].verification_status !== "PENDING" || pending.rows[0].presence !== "OFFLINE") {
      throw new Error("New companion must default to PENDING and OFFLINE.");
    }
    let blocked = false;
    try {
      await db.query("UPDATE companion_accounts SET presence='ONLINE' WHERE username=$1",["test-companion"]);
    } catch { blocked = true; }
    if (!blocked) throw new Error("Database allowed an unverified companion to go ONLINE.");
    console.log("EMMAUS embedded database schema test passed.");
  } finally {
    await db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
