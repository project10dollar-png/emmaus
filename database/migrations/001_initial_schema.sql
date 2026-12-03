-- EMMAUS PostgreSQL initial schema
-- Apply only to a new/empty EMMAUS database. Never put real user data in this file.
-- PostgreSQL 13+ recommended.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS admin_users (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id BIGSERIAL PRIMARY KEY,
  admin_id BIGINT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON admin_sessions(expires_at);

CREATE TABLE IF NOT EXISTS safeguarding_reports (
  id BIGSERIAL PRIMARY KEY,
  public_ref VARCHAR(24) NOT NULL UNIQUE,
  encrypted_payload TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'BARU'
    CHECK (status IN ('BARU','DITINJAU','DITINDAKLANJUTI','SELESAI')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS safeguarding_reports_created_idx ON safeguarding_reports(created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id BIGSERIAL PRIMARY KEY,
  admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  action VARCHAR(40) NOT NULL,
  report_ref VARCHAR(24),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS admin_audit_created_idx ON admin_audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS companion_accounts (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL CHECK(role IN ('Katekis awam','Frater / Suster','Imam')),
  full_name VARCHAR(120) NOT NULL,
  display_name VARCHAR(80) NOT NULL,
  diocese VARCHAR(120) NOT NULL,
  parish VARCHAR(120) NOT NULL,
  ordination_date DATE,
  formation_leader VARCHAR(120),
  ministry TEXT NOT NULL DEFAULT '',
  verifier_contact VARCHAR(180) NOT NULL,
  verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK(verification_status IN ('PENDING','VERIFIED','REJECTED')),
  presence VARCHAR(10) NOT NULL DEFAULT 'OFFLINE'
    CHECK(presence IN ('ONLINE','OFFLINE')),
  reviewer_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  verified_by BIGINT,
  CONSTRAINT companion_unverified_must_be_offline
    CHECK (verification_status = 'VERIFIED' OR presence = 'OFFLINE')
);
CREATE INDEX IF NOT EXISTS companion_public_idx ON companion_accounts(verification_status,presence);

CREATE TABLE IF NOT EXISTS companion_sessions (
  id BIGSERIAL PRIMARY KEY,
  companion_id BIGINT NOT NULL REFERENCES companion_accounts(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS companion_sessions_expiry_idx ON companion_sessions(expires_at);

CREATE TABLE IF NOT EXISTS companion_reviewers (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS companion_reviewer_sessions (
  id BIGSERIAL PRIMARY KEY,
  reviewer_id BIGINT NOT NULL REFERENCES companion_reviewers(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS companion_reviewer_sessions_expiry_idx ON companion_reviewer_sessions(expires_at);

CREATE TABLE IF NOT EXISTS companion_review_audit (
  id BIGSERIAL PRIMARY KEY,
  reviewer_id BIGINT REFERENCES companion_reviewers(id) ON DELETE SET NULL,
  companion_id BIGINT REFERENCES companion_accounts(id) ON DELETE SET NULL,
  action VARCHAR(30) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS companion_review_audit_idx ON companion_review_audit(created_at DESC);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  companion_id BIGINT NOT NULL REFERENCES companion_accounts(id) ON DELETE CASCADE,
  anonymous_token_hash CHAR(64) NOT NULL UNIQUE,
  topic VARCHAR(180) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK(status IN ('ACTIVE','ENDED','EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS chat_sessions_companion_idx ON chat_sessions(companion_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS chat_sessions_expiry_idx ON chat_sessions(expires_at);

CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGSERIAL PRIMARY KEY,
  chat_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender_role VARCHAR(16) NOT NULL CHECK(sender_role IN ('STORYTELLER','COMPANION')),
  encrypted_payload TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_messages_chat_idx ON chat_messages(chat_id,id);
