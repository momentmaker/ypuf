-- Files of a restored backup whose records are back and whose bytes aren't. They join `files` when the bytes arrive, so
-- that a file in the books always opens. account_id is who is putting them back, and whose storage they will use.
CREATE TABLE files_to_come (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  property_id TEXT REFERENCES properties (id) ON DELETE CASCADE,
  expense_id TEXT REFERENCES expenses (id) ON DELETE CASCADE,
  repair_id TEXT REFERENCES repairs (id) ON DELETE CASCADE,
  lease_id TEXT REFERENCES leases (id) ON DELETE SET NULL,
  moment TEXT,
  room TEXT,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  emailed_by TEXT,
  -- What the backup says about the bytes. Others are turned away, so that no record ends up with the wrong photo.
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  -- The listings that show it, as [{"listing_id", "position"}].
  listings_json TEXT NOT NULL,
  -- Where it is in the backup.
  path TEXT NOT NULL,
  -- The backup's folder in the owner's bucket. Null for a download, which has its files inside.
  folder TEXT
);
CREATE INDEX files_to_come_account ON files_to_come (account_id);
CREATE INDEX files_to_come_cluster ON files_to_come (cluster_id);
CREATE INDEX files_to_come_property ON files_to_come (property_id);
CREATE INDEX files_to_come_expense ON files_to_come (expense_id);
CREATE INDEX files_to_come_repair ON files_to_come (repair_id);
CREATE INDEX files_to_come_lease ON files_to_come (lease_id);
