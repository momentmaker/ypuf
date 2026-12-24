-- What an agent found in the owner's own spreadsheets, email, and folders. None of it counts until a person adds it.
CREATE TABLE drafts (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('property', 'expense')),
  -- A drafted property's name, or where an expense came from. Drafting the same one again replaces it.
  source TEXT NOT NULL,
  -- What an expense is for: the id of a property in ypuf, or the name of a drafted one. Null for a shared cost.
  property TEXT,
  record_json TEXT NOT NULL,
  agent_name TEXT,
  created_at TEXT NOT NULL,
  -- 1 only inside the transaction that moves it into the books.
  is_taken INTEGER NOT NULL DEFAULT 0 CHECK (is_taken IN (0, 1)),
  UNIQUE (cluster_id, kind, source)
);
