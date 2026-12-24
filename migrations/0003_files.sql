-- The bytes are in R2 under the file's id. A file belongs to an expense, or a property, or just the cluster.
-- account_id is whose storage it uses.
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  account_id TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  property_id TEXT,
  expense_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('receipt', 'photo', 'document')),
  name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  created_at TEXT NOT NULL,
  CHECK (property_id IS NULL OR expense_id IS NULL),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE,
  FOREIGN KEY (expense_id, cluster_id) REFERENCES expenses (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX files_cluster ON files (cluster_id, created_at);
CREATE INDEX files_property ON files (property_id);
CREATE INDEX files_expense ON files (expense_id);
CREATE INDEX files_account ON files (account_id);

-- Bytes waiting to be removed from R2. The trigger also covers files deleted along with a property or cluster.
CREATE TABLE deleted_files (id TEXT PRIMARY KEY);
CREATE TRIGGER files_deleted AFTER DELETE ON files
BEGIN
  INSERT INTO deleted_files (id) VALUES (OLD.id);
END;

-- One-time links for sending a file. Only a hash of the secret part is kept.
CREATE TABLE upload_links (
  token_hash TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  agent_name TEXT,
  property_id TEXT REFERENCES properties (id) ON DELETE CASCADE,
  expense_id TEXT REFERENCES expenses (id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
