-- Set for a visitor who came in without an email address. Only a demo lets anyone do that.
ALTER TABLE "user" ADD COLUMN "isAnonymous" integer;

-- Accounts that only exist to show ypuf. Each is deleted when it expires, and a regular install has none.
-- sample: what a visitor gets a copy of. neighbor: shares prices, so that the price book has something to say.
CREATE TABLE demo_accounts (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('sample', 'neighbor', 'guest')),
  is_ready INTEGER NOT NULL CHECK (is_ready IN (0, 1)),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX demo_accounts_kind ON demo_accounts (kind, created_at);
CREATE INDEX demo_accounts_expires ON demo_accounts (expires_at);
