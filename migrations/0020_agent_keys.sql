-- For an AI that can't use a connector. The person gives it a code that works once, and it trades the code for a key.
-- Only fingerprints are kept, so neither can be read from here.
CREATE TABLE agent_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES "user" (id) ON DELETE CASCADE,
  can_write INTEGER NOT NULL CHECK (can_write IN (0, 1)),
  expires_at TEXT NOT NULL
);

CREATE TABLE agent_keys (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  -- What the AI calls itself.
  name TEXT NOT NULL,
  can_write INTEGER NOT NULL CHECK (can_write IN (0, 1)),
  created_at TEXT NOT NULL
);
CREATE INDEX agent_keys_user ON agent_keys (user_id, created_at);
