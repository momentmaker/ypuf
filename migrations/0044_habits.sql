-- What the owner said when ypuf offered to do something from now on, after three times the same way. A no is kept, too,
-- so that it never asks again.
CREATE TABLE habits (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  -- What it's about, such as "reminders", "bill <property> hoa dues", or "store green thumb". See ABOUT in
  -- src/server/operations/habits.ts.
  about TEXT NOT NULL,
  is_on INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  -- Only for a store with a yes: how its receipts get filed.
  store TEXT,
  category TEXT,
  name_id TEXT REFERENCES expense_names (id) ON DELETE SET NULL,
  property_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (cluster_id, about),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX habits_property ON habits (property_id);
CREATE INDEX habits_name ON habits (name_id);

-- Receipts that ypuf doesn't file by itself any more. It looks at each one once, so one that doesn't fit keeps no other
-- waiting. And one that somebody took out of the books stays in the mailbox, whichever way they did that.
CREATE TABLE seen_receipts (
  file_id TEXT PRIMARY KEY REFERENCES files (id) ON DELETE CASCADE,
  seen_at TEXT NOT NULL
);
CREATE TRIGGER files_taken_back AFTER UPDATE OF expense_id ON files
WHEN OLD.expense_id IS NOT NULL AND NEW.expense_id IS NULL
BEGIN
  INSERT INTO seen_receipts (file_id, seen_at)
  SELECT NEW.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE NOT EXISTS (SELECT 1 FROM seen_receipts WHERE file_id = NEW.id);
END;

-- One reminder for whoever hasn't signed a paper. ypuf did this before there was a switch, so it starts out on.
ALTER TABLE house_rules ADD COLUMN reminds_signers INTEGER NOT NULL DEFAULT 1 CHECK (reminds_signers IN (0, 1));

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS habits_insert_noted;
CREATE TRIGGER habits_insert_noted AFTER INSERT ON habits WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'habits', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"about":' || json_quote(NEW.about) || ',"is_on":' || json_quote(NEW.is_on) || ',"store":' || json_quote(NEW.store) || ',"category":' || json_quote(NEW.category) || ',"name_id":' || json_quote(NEW.name_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS habits_update_noted;
CREATE TRIGGER habits_update_noted AFTER UPDATE ON habits WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'habits', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"about":' || json_quote(OLD.about) || ',"is_on":' || json_quote(OLD.is_on) || ',"store":' || json_quote(OLD.store) || ',"category":' || json_quote(OLD.category) || ',"name_id":' || json_quote(OLD.name_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"about":' || json_quote(NEW.about) || ',"is_on":' || json_quote(NEW.is_on) || ',"store":' || json_quote(NEW.store) || ',"category":' || json_quote(NEW.category) || ',"name_id":' || json_quote(NEW.name_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS habits_delete_noted;
CREATE TRIGGER habits_delete_noted AFTER DELETE ON habits WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'habits', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"about":' || json_quote(OLD.about) || ',"is_on":' || json_quote(OLD.is_on) || ',"store":' || json_quote(OLD.store) || ',"category":' || json_quote(OLD.category) || ',"name_id":' || json_quote(OLD.name_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS house_rules_insert_noted;
CREATE TRIGGER house_rules_insert_noted AFTER INSERT ON house_rules WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rules', NULL, '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"reminder_days":' || json_quote(NEW.reminder_days) || ',"repair_limit_cents":' || json_quote(NEW.repair_limit_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"warns_of_freeze":' || json_quote(NEW.warns_of_freeze) || ',"tells_of_visits":' || json_quote(NEW.tells_of_visits) || ',"set_by":' || json_quote(NEW.set_by) || ',"reminds_signers":' || json_quote(NEW.reminds_signers) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS house_rules_update_noted;
CREATE TRIGGER house_rules_update_noted AFTER UPDATE ON house_rules WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rules', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"reminder_days":' || json_quote(OLD.reminder_days) || ',"repair_limit_cents":' || json_quote(OLD.repair_limit_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"warns_of_freeze":' || json_quote(OLD.warns_of_freeze) || ',"tells_of_visits":' || json_quote(OLD.tells_of_visits) || ',"set_by":' || json_quote(OLD.set_by) || ',"reminds_signers":' || json_quote(OLD.reminds_signers) || '}', '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"reminder_days":' || json_quote(NEW.reminder_days) || ',"repair_limit_cents":' || json_quote(NEW.repair_limit_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"warns_of_freeze":' || json_quote(NEW.warns_of_freeze) || ',"tells_of_visits":' || json_quote(NEW.tells_of_visits) || ',"set_by":' || json_quote(NEW.set_by) || ',"reminds_signers":' || json_quote(NEW.reminds_signers) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS house_rules_delete_noted;
CREATE TRIGGER house_rules_delete_noted AFTER DELETE ON house_rules WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rules', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"reminder_days":' || json_quote(OLD.reminder_days) || ',"repair_limit_cents":' || json_quote(OLD.repair_limit_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"warns_of_freeze":' || json_quote(OLD.warns_of_freeze) || ',"tells_of_visits":' || json_quote(OLD.tells_of_visits) || ',"set_by":' || json_quote(OLD.set_by) || ',"reminds_signers":' || json_quote(OLD.reminds_signers) || '}', NULL FROM noting;
END;
