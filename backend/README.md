# EMMAUS Report API

Private safeguarding-report service. This service is independent of the Android app.

## Local setup
1. Install Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env` and set all values. Generate the encryption key with `openssl rand -base64 32`.
3. Install dependencies with `npm install`.
4. Run `npm start`.

Do not commit `.env`. Do not send passwords or the encryption key through chat or email.

## Required secrets
- `DATABASE_URL`: private PostgreSQL URL (same region as API in production).
- `REPORT_ENCRYPTION_KEY`: base64 for 32 cryptographically random bytes. Losing or rotating this key without a migration makes existing report contents unreadable.
- Three distinct admin username/password pairs. Passwords must be at least 14 characters.
- `CORS_ORIGINS=null` for the Android local-file WebView origin. Restrict additional origins to exact trusted HTTPS origins.

## API
- `GET /health`
- `POST /api/reports` (anonymous report intake)
- `POST /api/admin/login`
- `POST /api/admin/logout`
- `GET /api/admin/me`
- `POST /api/admin/password`
- `GET /api/admin/reports?status=BARU`
- `PATCH /api/admin/reports/:reference/status`
- `GET /api/admin/audit`

Admin API uses an opaque bearer session token; the database stores only its SHA-256 hash. Sessions expire after 8 hours. Passwords use Argon2id. Report details are encrypted before insertion using AES-256-GCM. The API does not collect reporter name, email, or phone number.

## Security and operations
This initial service still requires a safeguarding operating procedure before production: designate independent recipients, agree on retention and deletion, train admins, set up backups and recovery tests (including a protected backup of the encryption key), and perform penetration/security testing. Hosting/network infrastructure may process connection metadata, so do not promise absolute anonymity. Do not send report contents to public spreadsheets or the reported person.
