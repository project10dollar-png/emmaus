# EMMAUS database setup

Branch: `database-setup`

This branch contains the database schema and a local-first backend configuration using PGlite (embedded PostgreSQL-compatible database).

## No Render or Neon required for local operation

The API can run together with its database on a trusted computer. The persistent database directory defaults to `backend/data/emmaus/` and is excluded from Git. The owner bootstrap username is `Kaisar`; the password and encryption key must be created locally and stored only in `backend/.env`.

A GitHub branch is source storage, not a running server. To let Android devices connect, the computer running the API must be on and reachable over the network. Same-Wi-Fi testing is possible; access by users outside that network requires a reachable self-hosted network/server arrangement.

## Files

- `migrations/001_initial_schema.sql` — initial database schema, aligned with `backend/schema.sql`.
- `../backend/server.js` — API and local database adapter.
- `../backend/README.md` — setup and run instructions.

Never commit the actual `data/` database directory, `.env`, passwords, encryption keys, identity documents, chat messages, or safeguarding reports. Use synthetic data until security, backup/restore, and Android integration tests pass.
