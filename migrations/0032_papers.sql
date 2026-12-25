-- That somebody read what the papers are and aren't, before using the first one. Which words they saw is the version, in
-- src/shared/papers/index.ts.
CREATE TABLE paper_agreements (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  agreed_at TEXT NOT NULL
);
