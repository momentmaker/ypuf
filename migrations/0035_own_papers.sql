-- A PDF that the owner uses again and again, such as a lease from their lawyer, and what goes where on it.
CREATE TABLE own_papers (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  -- Null while the PDF is still to come from a backup.
  file_id TEXT REFERENCES files (id) ON DELETE SET NULL,
  -- A list of Box in src/shared/own-papers.ts.
  boxes_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX own_papers_cluster ON own_papers (cluster_id, created_at);
CREATE INDEX own_papers_file ON own_papers (file_id);

-- For a paper of the owner's own, while it's out: the PDF exactly as everyone reads it. Once everyone has signed, file_id
-- has all of it. And a list of Mark for what each of them puts where.
ALTER TABLE signings ADD COLUMN sent_file_id TEXT REFERENCES files (id) ON DELETE SET NULL;
ALTER TABLE signings ADD COLUMN marks_json TEXT;
CREATE INDEX signings_sent_file ON signings (sent_file_id);

-- A PDF that is still to come from a backup goes back to its paper.
ALTER TABLE files_to_come ADD COLUMN own_paper_id TEXT;

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS signings_insert_noted;
CREATE TRIGGER signings_insert_noted AFTER INSERT ON signings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signings', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"paper":' || json_quote(NEW.paper) || ',"title":' || json_quote(NEW.title) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"terms_json":' || json_quote(NEW.terms_json) || ',"status":' || json_quote(NEW.status) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || ',"expires_at":' || json_quote(NEW.expires_at) || ',"landlords_told_at":' || json_quote(NEW.landlords_told_at) || ',"done_at":' || json_quote(NEW.done_at) || ',"file_id":' || json_quote(NEW.file_id) || ',"is_copy_due":' || json_quote(NEW.is_copy_due) || ',"sent_file_id":' || json_quote(NEW.sent_file_id) || ',"marks_json":' || json_quote(NEW.marks_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS signings_update_noted;
CREATE TRIGGER signings_update_noted AFTER UPDATE ON signings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"paper":' || json_quote(OLD.paper) || ',"title":' || json_quote(OLD.title) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"terms_json":' || json_quote(OLD.terms_json) || ',"status":' || json_quote(OLD.status) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || ',"expires_at":' || json_quote(OLD.expires_at) || ',"landlords_told_at":' || json_quote(OLD.landlords_told_at) || ',"done_at":' || json_quote(OLD.done_at) || ',"file_id":' || json_quote(OLD.file_id) || ',"is_copy_due":' || json_quote(OLD.is_copy_due) || ',"sent_file_id":' || json_quote(OLD.sent_file_id) || ',"marks_json":' || json_quote(OLD.marks_json) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"paper":' || json_quote(NEW.paper) || ',"title":' || json_quote(NEW.title) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"terms_json":' || json_quote(NEW.terms_json) || ',"status":' || json_quote(NEW.status) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || ',"expires_at":' || json_quote(NEW.expires_at) || ',"landlords_told_at":' || json_quote(NEW.landlords_told_at) || ',"done_at":' || json_quote(NEW.done_at) || ',"file_id":' || json_quote(NEW.file_id) || ',"is_copy_due":' || json_quote(NEW.is_copy_due) || ',"sent_file_id":' || json_quote(NEW.sent_file_id) || ',"marks_json":' || json_quote(NEW.marks_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS signings_delete_noted;
CREATE TRIGGER signings_delete_noted AFTER DELETE ON signings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"paper":' || json_quote(OLD.paper) || ',"title":' || json_quote(OLD.title) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"terms_json":' || json_quote(OLD.terms_json) || ',"status":' || json_quote(OLD.status) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || ',"expires_at":' || json_quote(OLD.expires_at) || ',"landlords_told_at":' || json_quote(OLD.landlords_told_at) || ',"done_at":' || json_quote(OLD.done_at) || ',"file_id":' || json_quote(OLD.file_id) || ',"is_copy_due":' || json_quote(OLD.is_copy_due) || ',"sent_file_id":' || json_quote(OLD.sent_file_id) || ',"marks_json":' || json_quote(OLD.marks_json) || '}', NULL FROM noting;
END;
DROP TRIGGER IF EXISTS own_papers_insert_noted;
CREATE TRIGGER own_papers_insert_noted AFTER INSERT ON own_papers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'own_papers', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"file_id":' || json_quote(NEW.file_id) || ',"boxes_json":' || json_quote(NEW.boxes_json) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS own_papers_update_noted;
CREATE TRIGGER own_papers_update_noted AFTER UPDATE ON own_papers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'own_papers', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"file_id":' || json_quote(OLD.file_id) || ',"boxes_json":' || json_quote(OLD.boxes_json) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"file_id":' || json_quote(NEW.file_id) || ',"boxes_json":' || json_quote(NEW.boxes_json) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS own_papers_delete_noted;
CREATE TRIGGER own_papers_delete_noted AFTER DELETE ON own_papers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'own_papers', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"file_id":' || json_quote(OLD.file_id) || ',"boxes_json":' || json_quote(OLD.boxes_json) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;
