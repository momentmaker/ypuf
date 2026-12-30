-- The owner's own photo of where the water shuts off. Like the rest of a sticker, anyone who scans it can see this.
ALTER TABLE stickers ADD COLUMN water_photo_id TEXT REFERENCES files (id) ON DELETE SET NULL;
CREATE INDEX stickers_water_photo ON stickers (water_photo_id);

-- The ids of the stickers that show it, for when the photo comes back.
ALTER TABLE files_to_come ADD COLUMN stickers_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE trashed_files ADD COLUMN stickers_json TEXT NOT NULL DEFAULT '[]';

-- From scripts/undo-triggers.ts, because stickers have a new column.
DROP TRIGGER IF EXISTS stickers_insert_noted;
CREATE TRIGGER stickers_insert_noted AFTER INSERT ON stickers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'stickers', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"token":' || json_quote(NEW.token) || ',"is_on":' || json_quote(NEW.is_on) || ',"water_shutoff":' || json_quote(NEW.water_shutoff) || ',"breaker":' || json_quote(NEW.breaker) || ',"gas_shutoff":' || json_quote(NEW.gas_shutoff) || ',"emergency_phone":' || json_quote(NEW.emergency_phone) || ',"emergency_notes":' || json_quote(NEW.emergency_notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"trash_day":' || json_quote(NEW.trash_day) || ',"trash_notes":' || json_quote(NEW.trash_notes) || ',"wifi_name":' || json_quote(NEW.wifi_name) || ',"wifi_password":' || json_quote(NEW.wifi_password) || ',"parking":' || json_quote(NEW.parking) || ',"how_to_pay":' || json_quote(NEW.how_to_pay) || ',"water_photo_id":' || json_quote(NEW.water_photo_id) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS stickers_update_noted;
CREATE TRIGGER stickers_update_noted AFTER UPDATE ON stickers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'stickers', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"token":' || json_quote(OLD.token) || ',"is_on":' || json_quote(OLD.is_on) || ',"water_shutoff":' || json_quote(OLD.water_shutoff) || ',"breaker":' || json_quote(OLD.breaker) || ',"gas_shutoff":' || json_quote(OLD.gas_shutoff) || ',"emergency_phone":' || json_quote(OLD.emergency_phone) || ',"emergency_notes":' || json_quote(OLD.emergency_notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"trash_day":' || json_quote(OLD.trash_day) || ',"trash_notes":' || json_quote(OLD.trash_notes) || ',"wifi_name":' || json_quote(OLD.wifi_name) || ',"wifi_password":' || json_quote(OLD.wifi_password) || ',"parking":' || json_quote(OLD.parking) || ',"how_to_pay":' || json_quote(OLD.how_to_pay) || ',"water_photo_id":' || json_quote(OLD.water_photo_id) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"token":' || json_quote(NEW.token) || ',"is_on":' || json_quote(NEW.is_on) || ',"water_shutoff":' || json_quote(NEW.water_shutoff) || ',"breaker":' || json_quote(NEW.breaker) || ',"gas_shutoff":' || json_quote(NEW.gas_shutoff) || ',"emergency_phone":' || json_quote(NEW.emergency_phone) || ',"emergency_notes":' || json_quote(NEW.emergency_notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"trash_day":' || json_quote(NEW.trash_day) || ',"trash_notes":' || json_quote(NEW.trash_notes) || ',"wifi_name":' || json_quote(NEW.wifi_name) || ',"wifi_password":' || json_quote(NEW.wifi_password) || ',"parking":' || json_quote(NEW.parking) || ',"how_to_pay":' || json_quote(NEW.how_to_pay) || ',"water_photo_id":' || json_quote(NEW.water_photo_id) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS stickers_delete_noted;
CREATE TRIGGER stickers_delete_noted AFTER DELETE ON stickers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'stickers', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"token":' || json_quote(OLD.token) || ',"is_on":' || json_quote(OLD.is_on) || ',"water_shutoff":' || json_quote(OLD.water_shutoff) || ',"breaker":' || json_quote(OLD.breaker) || ',"gas_shutoff":' || json_quote(OLD.gas_shutoff) || ',"emergency_phone":' || json_quote(OLD.emergency_phone) || ',"emergency_notes":' || json_quote(OLD.emergency_notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"trash_day":' || json_quote(OLD.trash_day) || ',"trash_notes":' || json_quote(OLD.trash_notes) || ',"wifi_name":' || json_quote(OLD.wifi_name) || ',"wifi_password":' || json_quote(OLD.wifi_password) || ',"parking":' || json_quote(OLD.parking) || ',"how_to_pay":' || json_quote(OLD.how_to_pay) || ',"water_photo_id":' || json_quote(OLD.water_photo_id) || '}', NULL FROM noting;
END;
