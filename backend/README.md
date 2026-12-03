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


## Companion registration and approval workflow
New catechists, seminarians/religious, and priests register with a username and password. The API always creates the account with `PENDING` verification and `OFFLINE` presence. Pending users cannot log in or enable ONLINE. A separate companion-reviewer account must verify identity through an official parish, diocese, seminary, or religious congregation before setting the account to `VERIFIED`. Only verified profiles are returned by the public companion directory. Revoking verification immediately forces OFFLINE and invalidates companion sessions.

Configure three separate reviewer accounts as private deployment secrets:
- `COMPANION_REVIEWER1_USERNAME` / `COMPANION_REVIEWER1_PASSWORD`
- `COMPANION_REVIEWER2_USERNAME` / `COMPANION_REVIEWER2_PASSWORD`
- `COMPANION_REVIEWER3_USERNAME` / `COMPANION_REVIEWER3_PASSWORD`

Reviewer passwords must be at least 14 characters. These accounts are separate from safeguarding-report admins to avoid giving every report handler access to companion identity verification. Do not commit credentials. Existing installations must set all six reviewer variables before the updated API starts.

Companion API:
- `POST /api/companions/register`
- `POST /api/companions/login`
- `GET /api/companions/me`
- `PATCH /api/companions/me/presence`
- `POST /api/companions/logout`
- `GET /api/companions` (verified accounts only)

Reviewer API:
- `POST /api/reviewers/login`
- `GET /api/reviewers/me`
- `GET /api/reviewers/companions?status=PENDING`
- `PATCH /api/reviewers/companions/:id/status`
- `GET /api/reviewers/audit`
- `POST /api/reviewers/logout`

Registration currently stores profile text only; photo and document uploads are not enabled. Verification must be a human process, not approval based solely on the applicant's declaration.
