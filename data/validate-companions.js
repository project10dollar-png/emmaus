"use strict";
const fs = require("node:fs");
const path = require("node:path");
const file = path.join(__dirname, "companions.json");
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const allowedRoles = new Set(["Katekis awam", "Frater", "Suster", "Imam", "Frater / Suster"]);
const allowedStatuses = new Set(["PENDING", "VERIFIED", "REJECTED"]);
const allowedPresence = new Set(["ONLINE", "OFFLINE"]);
const allowedKeys = new Set(["id", "displayName", "role", "diocese", "community", "ministry", "verificationStatus", "presence"]);
if (!data || data.schemaVersion !== 1 || !Array.isArray(data.companions)) throw new Error("Struktur data/companions.json tidak valid.");
const ids = new Set();
for (const [i, p] of data.companions.entries()) {
  const label = "companions[" + i + "]";
  if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error(label + " harus berupa objek.");
  for (const key of Object.keys(p)) if (!allowedKeys.has(key)) throw new Error(label + " memuat kolom yang tidak diizinkan: " + key);
  for (const key of ["id", "displayName", "role", "verificationStatus", "presence"]) {
    if (typeof p[key] !== "string" || !p[key].trim()) throw new Error(label + "." + key + " wajib diisi.");
  }
  if (ids.has(p.id)) throw new Error("ID pendamping duplikat: " + p.id);
  ids.add(p.id);
  if (!allowedRoles.has(p.role)) throw new Error(label + ".role tidak dikenal.");
  if (!allowedStatuses.has(p.verificationStatus)) throw new Error(label + ".verificationStatus tidak valid.");
  if (!allowedPresence.has(p.presence)) throw new Error(label + ".presence tidak valid.");
  if (p.verificationStatus !== "VERIFIED" && p.presence !== "OFFLINE") throw new Error(label + ": pendamping belum/tidak diverifikasi wajib OFFLINE.");
}
console.log("Data pendamping valid: " + data.companions.length + " entri.");
