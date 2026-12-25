-- What an owner answers on every paper of a kind, such as how rent is paid. The next one starts with it.
CREATE TABLE usual_answers (
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  -- One of PAPER_IDS in src/shared/papers/paper.ts.
  paper TEXT NOT NULL,
  -- Answers by the id of the question, as JSON.
  answers_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (cluster_id, paper)
);

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS usual_answers_insert_noted;
CREATE TRIGGER usual_answers_insert_noted AFTER INSERT ON usual_answers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'usual_answers', NULL, '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"paper":' || json_quote(NEW.paper) || ',"answers_json":' || json_quote(NEW.answers_json) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS usual_answers_update_noted;
CREATE TRIGGER usual_answers_update_noted AFTER UPDATE ON usual_answers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'usual_answers', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"paper":' || json_quote(OLD.paper) || ',"answers_json":' || json_quote(OLD.answers_json) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"paper":' || json_quote(NEW.paper) || ',"answers_json":' || json_quote(NEW.answers_json) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS usual_answers_delete_noted;
CREATE TRIGGER usual_answers_delete_noted AFTER DELETE ON usual_answers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'usual_answers', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"paper":' || json_quote(OLD.paper) || ',"answers_json":' || json_quote(OLD.answers_json) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;
