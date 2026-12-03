# EMMAUS API — local-first setup

This backend now uses **PGlite**, an embedded PostgreSQL-compatible database. It does not require Render, Neon, or a separately installed PostgreSQL server.

## What this means

- The API and database run together on a trusted computer.
- Database files persist in `backend/data/emmaus/` by default (or `DATABASE_PATH`).
- The database directory is ignored by Git and must never be committed.
- The API is not automatically online just because its source is on GitHub. The computer running it must stay on and be reachable by the phones.
- For a small local test, connect an Android phone and the computer to the same trusted Wi-Fi and configure the app API URL to the computer's LAN address. For users outside that network, a reachable host/network setup is still required; no public hosting is created by a GitHub branch.

## First-time setup

Requirements: Node.js 20 or newer and npm.

1. Copy `.env.example` to `.env`.
2. Generate an encryption key locally:
   ```sh
   openssl rand -base64 32
   ```
   Paste the result as `REPORT_ENCRYPTION_KEY` in the local `.env`.
3. Set `OWNER_ADMIN_USERNAME=Kaisar`.
4. Choose a unique password of at least 14 characters for `OWNER_ADMIN_PASSWORD`. Do not send it in chat or commit it.
5. Install and start:
   ```sh
   npm install
   npm start
   ```
6. Check `http://localhost:8080/health`.

The owner account is bootstrapped on first startup. The password is hashed with Argon2id. The owner login creates sessions for the companion-review and safeguarding panels.

## Database and privacy

- The embedded database stores actual records only on the computer running this API, not in GitHub.
- Safeguarding report payloads and chat messages are encrypted by the backend using AES-256-GCM before insertion.
- The encryption key and owner password exist only in the local `.env`; back up the key securely. Losing it makes encrypted reports/messages unreadable.
- Never commit `.env`, the `data/` directory, database snapshots, passwords, tokens, identity documents, or real reports.
- Reports are scheduled for deletion after 30 days. Chat messages are deleted when a session ends or expires; chat metadata is retained for audit/operational purposes.
- This is a local/self-hosted deployment, not a managed high-availability service. Protect the computer, disk, OS account, backups, and network.

## Endpoints

- `POST /api/portal/login` — owner login
- `POST /api/admin/logout`, `GET /api/admin/me`, `POST /api/admin/password`
- `GET /api/admin/reports`, `PATCH /api/admin/reports/:reference/status`, `GET /api/admin/audit`
- `GET /api/reviewers/companions?status=PENDING`, `PATCH /api/reviewers/companions/:id/status`
- `POST /api/companions/register`, `POST /api/companions/login`, `PATCH /api/companions/me/presence`, `GET /api/companions`
- `POST /api/chats`, chat message/inbox/endpoints, with 45-minute expiry

## Before real use

Run the test suite, verify the embedded database survives a restart, test backup/restore and encryption-key recovery, test all Android API calls, and establish a safeguarding response procedure. Use synthetic data until those checks pass.
