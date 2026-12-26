-- A notice that the tenants got, such as to pay the rent or move out. A court asks when they got it, and how.
CREATE TABLE notices (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  lease_id TEXT NOT NULL,
  -- One of NOTICE_KINDS in src/shared/notices.ts.
  kind TEXT NOT NULL CHECK (kind IN ('pay_or_vacate', 'vacate', 'other')),
  title TEXT NOT NULL,
  -- Word for word, as a Paper in src/shared/papers/paper.ts. Null for one that ypuf didn't write.
  paper_json TEXT,
  -- The last day that it gives them. Null when it doesn't say one.
  leave_by TEXT,
  -- How many days it gives, when the paper leaves open from which one. Then leave_by follows given_on.
  open_days INTEGER,
  given_on TEXT NOT NULL,
  -- Such as 16:30. Null when nobody remembers.
  given_at TEXT,
  -- One of NOTICE_WAYS in src/shared/notices.ts.
  how TEXT NOT NULL CHECK (how IN ('hand', 'inside', 'mail', 'email', 'other')),
  -- Who took it, where it was left, or the tracking number.
  details TEXT,
  given_by TEXT,
  -- Photos and scans of it, as a list of ids. One that was deleted comes back by itself with its file.
  files_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (lease_id, cluster_id) REFERENCES leases (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX notices_cluster ON notices (cluster_id);
CREATE INDEX notices_lease ON notices (lease_id);

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS notices_insert_noted;
CREATE TRIGGER notices_insert_noted AFTER INSERT ON notices WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'notices', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"kind":' || json_quote(NEW.kind) || ',"title":' || json_quote(NEW.title) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"leave_by":' || json_quote(NEW.leave_by) || ',"open_days":' || json_quote(NEW.open_days) || ',"given_on":' || json_quote(NEW.given_on) || ',"given_at":' || json_quote(NEW.given_at) || ',"how":' || json_quote(NEW.how) || ',"details":' || json_quote(NEW.details) || ',"given_by":' || json_quote(NEW.given_by) || ',"files_json":' || json_quote(NEW.files_json) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS notices_update_noted;
CREATE TRIGGER notices_update_noted AFTER UPDATE ON notices WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'notices', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"kind":' || json_quote(OLD.kind) || ',"title":' || json_quote(OLD.title) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"leave_by":' || json_quote(OLD.leave_by) || ',"open_days":' || json_quote(OLD.open_days) || ',"given_on":' || json_quote(OLD.given_on) || ',"given_at":' || json_quote(OLD.given_at) || ',"how":' || json_quote(OLD.how) || ',"details":' || json_quote(OLD.details) || ',"given_by":' || json_quote(OLD.given_by) || ',"files_json":' || json_quote(OLD.files_json) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"kind":' || json_quote(NEW.kind) || ',"title":' || json_quote(NEW.title) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"leave_by":' || json_quote(NEW.leave_by) || ',"open_days":' || json_quote(NEW.open_days) || ',"given_on":' || json_quote(NEW.given_on) || ',"given_at":' || json_quote(NEW.given_at) || ',"how":' || json_quote(NEW.how) || ',"details":' || json_quote(NEW.details) || ',"given_by":' || json_quote(NEW.given_by) || ',"files_json":' || json_quote(NEW.files_json) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS notices_delete_noted;
CREATE TRIGGER notices_delete_noted AFTER DELETE ON notices WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'notices', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"kind":' || json_quote(OLD.kind) || ',"title":' || json_quote(OLD.title) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"leave_by":' || json_quote(OLD.leave_by) || ',"open_days":' || json_quote(OLD.open_days) || ',"given_on":' || json_quote(OLD.given_on) || ',"given_at":' || json_quote(OLD.given_at) || ',"how":' || json_quote(OLD.how) || ',"details":' || json_quote(OLD.details) || ',"given_by":' || json_quote(OLD.given_by) || ',"files_json":' || json_quote(OLD.files_json) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;
