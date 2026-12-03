# EMMAUS — Database setup branch

Branch: `database-setup`

This branch contains the PostgreSQL schema and setup notes for the EMMAUS backend. It is separate from `main` so database work can be reviewed before integration.

## Contents

- `migrations/001_initial_schema.sql` — initial PostgreSQL schema for admin accounts/sessions, companion accounts and verification, anonymous chat sessions/messages, safeguarding reports, and audit logs.

## Important distinction

GitHub stores the SQL migration files; **a GitHub branch is not a running database**. No PostgreSQL instance has been created, no data is stored or accepted, and the EMMAUS app is not connected to a live database yet.

## Apply to a new database

1. Provision an empty PostgreSQL database (PostgreSQL 13+ recommended).
2. Keep its connection string in the hosting provider's secret/environment settings as `DATABASE_URL`. Never commit it.
3. Apply `migrations/001_initial_schema.sql` once using a trusted database client.
4. Configure the backend's encryption key and administrator bootstrap credentials as server-side secrets.
5. Deploy the API and test with synthetic accounts only before any real personal or pastoral data is entered.

Do not run this initial migration against a database containing existing data without first reviewing the schema and preparing a migration plan.

## Data protection rules

- Never commit production records, personal identity documents, passwords, API tokens, connection strings, or encryption keys.
- Companion accounts start as `PENDING` and `OFFLINE`; the database constraint prevents unverified accounts from being online.
- Only encrypted report payloads should be stored in `safeguarding_reports.encrypted_payload`.
- Chat message payloads are encrypted by the backend before insertion.
- Chat messages are intended to be removed when a session ends or expires. The backend cleanup process must be deployed and monitored; the schema alone does not perform timed deletion.
- Report retention is enforced by backend cleanup, not by this schema. Backups and provider retention policies must also be considered.
- Use least-privilege database credentials and restrict access to safeguarding reports.

## Before production

Review the backend's SQL queries against this schema, test all routes, test expiry/deletion behavior, verify encryption-key backup/recovery, configure backups and access controls, and document a safeguarding response procedure.
