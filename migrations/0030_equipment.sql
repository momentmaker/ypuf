-- The house book: what is in each rental, how old it is, and until when it has a warranty. The kinds are in
-- src/shared/equipment.ts.
CREATE TABLE equipment (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT NOT NULL,
  -- Null when it is for the whole place.
  unit_id TEXT REFERENCES units (id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  -- The owner's own word for it.
  name TEXT,
  brand TEXT,
  model TEXT,
  serial TEXT,
  -- "2014", or "2014-06" when the month is known.
  made_on TEXT,
  installed_on TEXT,
  warranty_until TEXT,
  -- The owner knows that the warranty ends soon.
  is_warranty_seen INTEGER NOT NULL DEFAULT 0 CHECK (is_warranty_seen IN (0, 1)),
  notes TEXT,
  -- A photo of its label.
  photo_id TEXT REFERENCES files (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX equipment_cluster ON equipment (cluster_id);
CREATE INDEX equipment_property ON equipment (property_id);
CREATE INDEX equipment_photo ON equipment (photo_id);

-- What in the house book shows a file of a restored backup, as a list of ids. They're linked once the file is there.
ALTER TABLE files_to_come ADD COLUMN equipment_json TEXT NOT NULL DEFAULT '[]';

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS equipment_insert_noted;
CREATE TRIGGER equipment_insert_noted AFTER INSERT ON equipment WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'equipment', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"kind":' || json_quote(NEW.kind) || ',"name":' || json_quote(NEW.name) || ',"brand":' || json_quote(NEW.brand) || ',"model":' || json_quote(NEW.model) || ',"serial":' || json_quote(NEW.serial) || ',"made_on":' || json_quote(NEW.made_on) || ',"installed_on":' || json_quote(NEW.installed_on) || ',"warranty_until":' || json_quote(NEW.warranty_until) || ',"is_warranty_seen":' || json_quote(NEW.is_warranty_seen) || ',"notes":' || json_quote(NEW.notes) || ',"photo_id":' || json_quote(NEW.photo_id) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS equipment_update_noted;
CREATE TRIGGER equipment_update_noted AFTER UPDATE ON equipment WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'equipment', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"kind":' || json_quote(OLD.kind) || ',"name":' || json_quote(OLD.name) || ',"brand":' || json_quote(OLD.brand) || ',"model":' || json_quote(OLD.model) || ',"serial":' || json_quote(OLD.serial) || ',"made_on":' || json_quote(OLD.made_on) || ',"installed_on":' || json_quote(OLD.installed_on) || ',"warranty_until":' || json_quote(OLD.warranty_until) || ',"is_warranty_seen":' || json_quote(OLD.is_warranty_seen) || ',"notes":' || json_quote(OLD.notes) || ',"photo_id":' || json_quote(OLD.photo_id) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"kind":' || json_quote(NEW.kind) || ',"name":' || json_quote(NEW.name) || ',"brand":' || json_quote(NEW.brand) || ',"model":' || json_quote(NEW.model) || ',"serial":' || json_quote(NEW.serial) || ',"made_on":' || json_quote(NEW.made_on) || ',"installed_on":' || json_quote(NEW.installed_on) || ',"warranty_until":' || json_quote(NEW.warranty_until) || ',"is_warranty_seen":' || json_quote(NEW.is_warranty_seen) || ',"notes":' || json_quote(NEW.notes) || ',"photo_id":' || json_quote(NEW.photo_id) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS equipment_delete_noted;
CREATE TRIGGER equipment_delete_noted AFTER DELETE ON equipment WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'equipment', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"kind":' || json_quote(OLD.kind) || ',"name":' || json_quote(OLD.name) || ',"brand":' || json_quote(OLD.brand) || ',"model":' || json_quote(OLD.model) || ',"serial":' || json_quote(OLD.serial) || ',"made_on":' || json_quote(OLD.made_on) || ',"installed_on":' || json_quote(OLD.installed_on) || ',"warranty_until":' || json_quote(OLD.warranty_until) || ',"is_warranty_seen":' || json_quote(OLD.is_warranty_seen) || ',"notes":' || json_quote(OLD.notes) || ',"photo_id":' || json_quote(OLD.photo_id) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;
