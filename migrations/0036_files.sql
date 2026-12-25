-- The day a photo was taken, from the photo itself. Null when it doesn't say.
ALTER TABLE files ADD COLUMN taken_on TEXT;
ALTER TABLE files_to_come ADD COLUMN taken_on TEXT;

-- Files that somebody deleted, for as long as they can be put back. They have a table of their own so that nothing else
-- has to remember to leave them out.
CREATE TABLE trashed_files (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  account_id TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  property_id TEXT REFERENCES properties (id) ON DELETE CASCADE,
  expense_id TEXT REFERENCES expenses (id) ON DELETE CASCADE,
  repair_id TEXT REFERENCES repairs (id) ON DELETE CASCADE,
  lease_id TEXT REFERENCES leases (id) ON DELETE SET NULL,
  moment TEXT,
  room TEXT,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  emailed_by TEXT,
  read_json TEXT,
  taken_on TEXT,
  -- The listings that showed it, as [{"listing_id", "position"}], and the ids of the equipment whose label it shows.
  listings_json TEXT NOT NULL,
  equipment_json TEXT NOT NULL,
  -- The signing that it's the finished paper of.
  signing_id TEXT,
  deleted_at TEXT NOT NULL
);
CREATE INDEX trashed_files_cluster ON trashed_files (cluster_id, deleted_at);
CREATE INDEX trashed_files_account ON trashed_files (account_id, deleted_at);
CREATE INDEX trashed_files_deleted_at ON trashed_files (deleted_at);
CREATE INDEX trashed_files_property ON trashed_files (property_id);
CREATE INDEX trashed_files_expense ON trashed_files (expense_id);
CREATE INDEX trashed_files_repair ON trashed_files (repair_id);
CREATE INDEX trashed_files_lease ON trashed_files (lease_id);

-- The bytes only go once a file is in neither table.
DROP TRIGGER files_deleted;
CREATE TRIGGER files_deleted AFTER DELETE ON files
WHEN NOT EXISTS (SELECT 1 FROM trashed_files WHERE id = OLD.id)
BEGIN
  INSERT INTO deleted_files (id) VALUES (OLD.id);
END;
CREATE TRIGGER trashed_files_deleted AFTER DELETE ON trashed_files
WHEN NOT EXISTS (SELECT 1 FROM files WHERE id = OLD.id)
BEGIN
  INSERT INTO deleted_files (id) VALUES (OLD.id);
END;

-- From scripts/undo-triggers.ts, because files have a new column.
DROP TRIGGER IF EXISTS files_insert_noted;
CREATE TRIGGER files_insert_noted AFTER INSERT ON files WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'files', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"account_id":' || json_quote(NEW.account_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"kind":' || json_quote(NEW.kind) || ',"name":' || json_quote(NEW.name) || ',"content_type":' || json_quote(NEW.content_type) || ',"size_bytes":' || json_quote(NEW.size_bytes) || ',"created_at":' || json_quote(NEW.created_at) || ',"repair_id":' || json_quote(NEW.repair_id) || ',"emailed_by":' || json_quote(NEW.emailed_by) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"moment":' || json_quote(NEW.moment) || ',"room":' || json_quote(NEW.room) || ',"read_json":' || json_quote(NEW.read_json) || ',"taken_on":' || json_quote(NEW.taken_on) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS files_update_noted;
CREATE TRIGGER files_update_noted AFTER UPDATE ON files WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'files', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"account_id":' || json_quote(OLD.account_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"kind":' || json_quote(OLD.kind) || ',"name":' || json_quote(OLD.name) || ',"content_type":' || json_quote(OLD.content_type) || ',"size_bytes":' || json_quote(OLD.size_bytes) || ',"created_at":' || json_quote(OLD.created_at) || ',"repair_id":' || json_quote(OLD.repair_id) || ',"emailed_by":' || json_quote(OLD.emailed_by) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"moment":' || json_quote(OLD.moment) || ',"room":' || json_quote(OLD.room) || ',"read_json":' || json_quote(OLD.read_json) || ',"taken_on":' || json_quote(OLD.taken_on) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"account_id":' || json_quote(NEW.account_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"kind":' || json_quote(NEW.kind) || ',"name":' || json_quote(NEW.name) || ',"content_type":' || json_quote(NEW.content_type) || ',"size_bytes":' || json_quote(NEW.size_bytes) || ',"created_at":' || json_quote(NEW.created_at) || ',"repair_id":' || json_quote(NEW.repair_id) || ',"emailed_by":' || json_quote(NEW.emailed_by) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"moment":' || json_quote(NEW.moment) || ',"room":' || json_quote(NEW.room) || ',"read_json":' || json_quote(NEW.read_json) || ',"taken_on":' || json_quote(NEW.taken_on) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS files_delete_noted;
CREATE TRIGGER files_delete_noted AFTER DELETE ON files WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'files', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"account_id":' || json_quote(OLD.account_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"kind":' || json_quote(OLD.kind) || ',"name":' || json_quote(OLD.name) || ',"content_type":' || json_quote(OLD.content_type) || ',"size_bytes":' || json_quote(OLD.size_bytes) || ',"created_at":' || json_quote(OLD.created_at) || ',"repair_id":' || json_quote(OLD.repair_id) || ',"emailed_by":' || json_quote(OLD.emailed_by) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"moment":' || json_quote(OLD.moment) || ',"room":' || json_quote(OLD.room) || ',"read_json":' || json_quote(OLD.read_json) || ',"taken_on":' || json_quote(OLD.taken_on) || '}', NULL FROM noting;
END;
