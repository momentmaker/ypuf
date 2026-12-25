-- So that a person can take back what their AI did. While an AI's change runs, `noting` holds its id in activity_log,
-- and the triggers below write down every row that it adds, changes, or deletes, with what the row was before. The
-- change and its notes land together, or not at all. src/server/undo.ts puts the rows back.
CREATE TABLE noting (
  change_id TEXT NOT NULL
);

CREATE TABLE row_changes (
  id INTEGER PRIMARY KEY,
  -- The log entry comes after the first of the rows, so this is checked at the end.
  change_id TEXT NOT NULL REFERENCES activity_log (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  table_name TEXT NOT NULL,
  -- Null when the row is new.
  old_json TEXT,
  -- Null when the row is gone.
  new_json TEXT
);
CREATE INDEX row_changes_change ON row_changes (change_id);

CREATE TABLE undone_changes (
  change_id TEXT PRIMARY KEY REFERENCES activity_log (id) ON DELETE CASCADE,
  -- The same for everything that was taken back at once.
  undo_id TEXT NOT NULL,
  undone_at TEXT NOT NULL
);
CREATE INDEX undone_changes_undo ON undone_changes (undo_id);

-- From scripts/undo-triggers.ts. A migration that adds a column to one of these tables needs new ones for it.
DROP TRIGGER IF EXISTS owners_insert_noted;
CREATE TRIGGER owners_insert_noted AFTER INSERT ON owners WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'owners', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"kind":' || json_quote(NEW.kind) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS owners_update_noted;
CREATE TRIGGER owners_update_noted AFTER UPDATE ON owners WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'owners', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"kind":' || json_quote(OLD.kind) || ',"created_at":' || json_quote(OLD.created_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"kind":' || json_quote(NEW.kind) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS owners_delete_noted;
CREATE TRIGGER owners_delete_noted AFTER DELETE ON owners WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'owners', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"kind":' || json_quote(OLD.kind) || ',"created_at":' || json_quote(OLD.created_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS properties_insert_noted;
CREATE TRIGGER properties_insert_noted AFTER INSERT ON properties WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'properties', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"account_id":' || json_quote(NEW.account_id) || ',"street":' || json_quote(NEW.street) || ',"city":' || json_quote(NEW.city) || ',"state":' || json_quote(NEW.state) || ',"zip":' || json_quote(NEW.zip) || ',"county":' || json_quote(NEW.county) || ',"kind":' || json_quote(NEW.kind) || ',"nickname":' || json_quote(NEW.nickname) || ',"bedrooms":' || json_quote(NEW.bedrooms) || ',"bathrooms":' || json_quote(NEW.bathrooms) || ',"square_feet":' || json_quote(NEW.square_feet) || ',"year_built":' || json_quote(NEW.year_built) || ',"purchased_on":' || json_quote(NEW.purchased_on) || ',"purchase_price_cents":' || json_quote(NEW.purchase_price_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"house_json":' || json_quote(NEW.house_json) || ',"building":' || json_quote(NEW.building) || ',"in_service_on":' || json_quote(NEW.in_service_on) || ',"land_share_basis_points":' || json_quote(NEW.land_share_basis_points) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS properties_update_noted;
CREATE TRIGGER properties_update_noted AFTER UPDATE ON properties WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'properties', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"account_id":' || json_quote(OLD.account_id) || ',"street":' || json_quote(OLD.street) || ',"city":' || json_quote(OLD.city) || ',"state":' || json_quote(OLD.state) || ',"zip":' || json_quote(OLD.zip) || ',"county":' || json_quote(OLD.county) || ',"kind":' || json_quote(OLD.kind) || ',"nickname":' || json_quote(OLD.nickname) || ',"bedrooms":' || json_quote(OLD.bedrooms) || ',"bathrooms":' || json_quote(OLD.bathrooms) || ',"square_feet":' || json_quote(OLD.square_feet) || ',"year_built":' || json_quote(OLD.year_built) || ',"purchased_on":' || json_quote(OLD.purchased_on) || ',"purchase_price_cents":' || json_quote(OLD.purchase_price_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"house_json":' || json_quote(OLD.house_json) || ',"building":' || json_quote(OLD.building) || ',"in_service_on":' || json_quote(OLD.in_service_on) || ',"land_share_basis_points":' || json_quote(OLD.land_share_basis_points) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"account_id":' || json_quote(NEW.account_id) || ',"street":' || json_quote(NEW.street) || ',"city":' || json_quote(NEW.city) || ',"state":' || json_quote(NEW.state) || ',"zip":' || json_quote(NEW.zip) || ',"county":' || json_quote(NEW.county) || ',"kind":' || json_quote(NEW.kind) || ',"nickname":' || json_quote(NEW.nickname) || ',"bedrooms":' || json_quote(NEW.bedrooms) || ',"bathrooms":' || json_quote(NEW.bathrooms) || ',"square_feet":' || json_quote(NEW.square_feet) || ',"year_built":' || json_quote(NEW.year_built) || ',"purchased_on":' || json_quote(NEW.purchased_on) || ',"purchase_price_cents":' || json_quote(NEW.purchase_price_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"house_json":' || json_quote(NEW.house_json) || ',"building":' || json_quote(NEW.building) || ',"in_service_on":' || json_quote(NEW.in_service_on) || ',"land_share_basis_points":' || json_quote(NEW.land_share_basis_points) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS properties_delete_noted;
CREATE TRIGGER properties_delete_noted AFTER DELETE ON properties WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'properties', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"account_id":' || json_quote(OLD.account_id) || ',"street":' || json_quote(OLD.street) || ',"city":' || json_quote(OLD.city) || ',"state":' || json_quote(OLD.state) || ',"zip":' || json_quote(OLD.zip) || ',"county":' || json_quote(OLD.county) || ',"kind":' || json_quote(OLD.kind) || ',"nickname":' || json_quote(OLD.nickname) || ',"bedrooms":' || json_quote(OLD.bedrooms) || ',"bathrooms":' || json_quote(OLD.bathrooms) || ',"square_feet":' || json_quote(OLD.square_feet) || ',"year_built":' || json_quote(OLD.year_built) || ',"purchased_on":' || json_quote(OLD.purchased_on) || ',"purchase_price_cents":' || json_quote(OLD.purchase_price_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"house_json":' || json_quote(OLD.house_json) || ',"building":' || json_quote(OLD.building) || ',"in_service_on":' || json_quote(OLD.in_service_on) || ',"land_share_basis_points":' || json_quote(OLD.land_share_basis_points) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS units_insert_noted;
CREATE TRIGGER units_insert_noted AFTER INSERT ON units WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'units', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"name":' || json_quote(NEW.name) || ',"bedrooms":' || json_quote(NEW.bedrooms) || ',"bathrooms":' || json_quote(NEW.bathrooms) || ',"square_feet":' || json_quote(NEW.square_feet) || ',"position":' || json_quote(NEW.position) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS units_update_noted;
CREATE TRIGGER units_update_noted AFTER UPDATE ON units WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'units', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"name":' || json_quote(OLD.name) || ',"bedrooms":' || json_quote(OLD.bedrooms) || ',"bathrooms":' || json_quote(OLD.bathrooms) || ',"square_feet":' || json_quote(OLD.square_feet) || ',"position":' || json_quote(OLD.position) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"name":' || json_quote(NEW.name) || ',"bedrooms":' || json_quote(NEW.bedrooms) || ',"bathrooms":' || json_quote(NEW.bathrooms) || ',"square_feet":' || json_quote(NEW.square_feet) || ',"position":' || json_quote(NEW.position) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS units_delete_noted;
CREATE TRIGGER units_delete_noted AFTER DELETE ON units WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'units', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"name":' || json_quote(OLD.name) || ',"bedrooms":' || json_quote(OLD.bedrooms) || ',"bathrooms":' || json_quote(OLD.bathrooms) || ',"square_feet":' || json_quote(OLD.square_feet) || ',"position":' || json_quote(OLD.position) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS property_owners_insert_noted;
CREATE TRIGGER property_owners_insert_noted AFTER INSERT ON property_owners WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'property_owners', NULL, '{"property_id":' || json_quote(NEW.property_id) || ',"owner_id":' || json_quote(NEW.owner_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"share_basis_points":' || json_quote(NEW.share_basis_points) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS property_owners_update_noted;
CREATE TRIGGER property_owners_update_noted AFTER UPDATE ON property_owners WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'property_owners', '{"property_id":' || json_quote(OLD.property_id) || ',"owner_id":' || json_quote(OLD.owner_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"share_basis_points":' || json_quote(OLD.share_basis_points) || '}', '{"property_id":' || json_quote(NEW.property_id) || ',"owner_id":' || json_quote(NEW.owner_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"share_basis_points":' || json_quote(NEW.share_basis_points) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS property_owners_delete_noted;
CREATE TRIGGER property_owners_delete_noted AFTER DELETE ON property_owners WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'property_owners', '{"property_id":' || json_quote(OLD.property_id) || ',"owner_id":' || json_quote(OLD.owner_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"share_basis_points":' || json_quote(OLD.share_basis_points) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS property_tax_years_insert_noted;
CREATE TRIGGER property_tax_years_insert_noted AFTER INSERT ON property_tax_years WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'property_tax_years', NULL, '{"property_id":' || json_quote(NEW.property_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"year":' || json_quote(NEW.year) || ',"days_rented":' || json_quote(NEW.days_rented) || ',"days_personal":' || json_quote(NEW.days_personal) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS property_tax_years_update_noted;
CREATE TRIGGER property_tax_years_update_noted AFTER UPDATE ON property_tax_years WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'property_tax_years', '{"property_id":' || json_quote(OLD.property_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"year":' || json_quote(OLD.year) || ',"days_rented":' || json_quote(OLD.days_rented) || ',"days_personal":' || json_quote(OLD.days_personal) || '}', '{"property_id":' || json_quote(NEW.property_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"year":' || json_quote(NEW.year) || ',"days_rented":' || json_quote(NEW.days_rented) || ',"days_personal":' || json_quote(NEW.days_personal) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS property_tax_years_delete_noted;
CREATE TRIGGER property_tax_years_delete_noted AFTER DELETE ON property_tax_years WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'property_tax_years', '{"property_id":' || json_quote(OLD.property_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"year":' || json_quote(OLD.year) || ',"days_rented":' || json_quote(OLD.days_rented) || ',"days_personal":' || json_quote(OLD.days_personal) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS expense_names_insert_noted;
CREATE TRIGGER expense_names_insert_noted AFTER INSERT ON expense_names WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'expense_names', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"category":' || json_quote(NEW.category) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS expense_names_update_noted;
CREATE TRIGGER expense_names_update_noted AFTER UPDATE ON expense_names WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'expense_names', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"category":' || json_quote(OLD.category) || ',"created_at":' || json_quote(OLD.created_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"category":' || json_quote(NEW.category) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS expense_names_delete_noted;
CREATE TRIGGER expense_names_delete_noted AFTER DELETE ON expense_names WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'expense_names', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"category":' || json_quote(OLD.category) || ',"created_at":' || json_quote(OLD.created_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS expenses_insert_noted;
CREATE TRIGGER expenses_insert_noted AFTER INSERT ON expenses WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'expenses', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"spent_on":' || json_quote(NEW.spent_on) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"category":' || json_quote(NEW.category) || ',"vendor":' || json_quote(NEW.vendor) || ',"description":' || json_quote(NEW.description) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"no_receipt":' || json_quote(NEW.no_receipt) || ',"name_id":' || json_quote(NEW.name_id) || ',"payment_id":' || json_quote(NEW.payment_id) || ',"in_service_on":' || json_quote(NEW.in_service_on) || ',"depreciates_as":' || json_quote(NEW.depreciates_as) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS expenses_update_noted;
CREATE TRIGGER expenses_update_noted AFTER UPDATE ON expenses WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'expenses', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"spent_on":' || json_quote(OLD.spent_on) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"category":' || json_quote(OLD.category) || ',"vendor":' || json_quote(OLD.vendor) || ',"description":' || json_quote(OLD.description) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"no_receipt":' || json_quote(OLD.no_receipt) || ',"name_id":' || json_quote(OLD.name_id) || ',"payment_id":' || json_quote(OLD.payment_id) || ',"in_service_on":' || json_quote(OLD.in_service_on) || ',"depreciates_as":' || json_quote(OLD.depreciates_as) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"spent_on":' || json_quote(NEW.spent_on) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"category":' || json_quote(NEW.category) || ',"vendor":' || json_quote(NEW.vendor) || ',"description":' || json_quote(NEW.description) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"no_receipt":' || json_quote(NEW.no_receipt) || ',"name_id":' || json_quote(NEW.name_id) || ',"payment_id":' || json_quote(NEW.payment_id) || ',"in_service_on":' || json_quote(NEW.in_service_on) || ',"depreciates_as":' || json_quote(NEW.depreciates_as) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS expenses_delete_noted;
CREATE TRIGGER expenses_delete_noted AFTER DELETE ON expenses WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'expenses', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"spent_on":' || json_quote(OLD.spent_on) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"category":' || json_quote(OLD.category) || ',"vendor":' || json_quote(OLD.vendor) || ',"description":' || json_quote(OLD.description) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"no_receipt":' || json_quote(OLD.no_receipt) || ',"name_id":' || json_quote(OLD.name_id) || ',"payment_id":' || json_quote(OLD.payment_id) || ',"in_service_on":' || json_quote(OLD.in_service_on) || ',"depreciates_as":' || json_quote(OLD.depreciates_as) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS bills_insert_noted;
CREATE TRIGGER bills_insert_noted AFTER INSERT ON bills WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'bills', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"title":' || json_quote(NEW.title) || ',"vendor":' || json_quote(NEW.vendor) || ',"category":' || json_quote(NEW.category) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"due_on":' || json_quote(NEW.due_on) || ',"every_months":' || json_quote(NEW.every_months) || ',"due_day":' || json_quote(NEW.due_day) || ',"pays_itself":' || json_quote(NEW.pays_itself) || ',"loan_rate":' || json_quote(NEW.loan_rate) || ',"loan_balance_cents":' || json_quote(NEW.loan_balance_cents) || ',"loan_escrow_cents":' || json_quote(NEW.loan_escrow_cents) || ',"previous_id":' || json_quote(NEW.previous_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"estimate_cents":' || json_quote(NEW.estimate_cents) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS bills_update_noted;
CREATE TRIGGER bills_update_noted AFTER UPDATE ON bills WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'bills', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"title":' || json_quote(OLD.title) || ',"vendor":' || json_quote(OLD.vendor) || ',"category":' || json_quote(OLD.category) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"due_on":' || json_quote(OLD.due_on) || ',"every_months":' || json_quote(OLD.every_months) || ',"due_day":' || json_quote(OLD.due_day) || ',"pays_itself":' || json_quote(OLD.pays_itself) || ',"loan_rate":' || json_quote(OLD.loan_rate) || ',"loan_balance_cents":' || json_quote(OLD.loan_balance_cents) || ',"loan_escrow_cents":' || json_quote(OLD.loan_escrow_cents) || ',"previous_id":' || json_quote(OLD.previous_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"estimate_cents":' || json_quote(OLD.estimate_cents) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"title":' || json_quote(NEW.title) || ',"vendor":' || json_quote(NEW.vendor) || ',"category":' || json_quote(NEW.category) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"due_on":' || json_quote(NEW.due_on) || ',"every_months":' || json_quote(NEW.every_months) || ',"due_day":' || json_quote(NEW.due_day) || ',"pays_itself":' || json_quote(NEW.pays_itself) || ',"loan_rate":' || json_quote(NEW.loan_rate) || ',"loan_balance_cents":' || json_quote(NEW.loan_balance_cents) || ',"loan_escrow_cents":' || json_quote(NEW.loan_escrow_cents) || ',"previous_id":' || json_quote(NEW.previous_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"estimate_cents":' || json_quote(NEW.estimate_cents) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS bills_delete_noted;
CREATE TRIGGER bills_delete_noted AFTER DELETE ON bills WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'bills', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"title":' || json_quote(OLD.title) || ',"vendor":' || json_quote(OLD.vendor) || ',"category":' || json_quote(OLD.category) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"due_on":' || json_quote(OLD.due_on) || ',"every_months":' || json_quote(OLD.every_months) || ',"due_day":' || json_quote(OLD.due_day) || ',"pays_itself":' || json_quote(OLD.pays_itself) || ',"loan_rate":' || json_quote(OLD.loan_rate) || ',"loan_balance_cents":' || json_quote(OLD.loan_balance_cents) || ',"loan_escrow_cents":' || json_quote(OLD.loan_escrow_cents) || ',"previous_id":' || json_quote(OLD.previous_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"estimate_cents":' || json_quote(OLD.estimate_cents) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS vendors_insert_noted;
CREATE TRIGGER vendors_insert_noted AFTER INSERT ON vendors WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'vendors', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"trade":' || json_quote(NEW.trade) || ',"phone":' || json_quote(NEW.phone) || ',"email":' || json_quote(NEW.email) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS vendors_update_noted;
CREATE TRIGGER vendors_update_noted AFTER UPDATE ON vendors WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'vendors', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"trade":' || json_quote(OLD.trade) || ',"phone":' || json_quote(OLD.phone) || ',"email":' || json_quote(OLD.email) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"name":' || json_quote(NEW.name) || ',"trade":' || json_quote(NEW.trade) || ',"phone":' || json_quote(NEW.phone) || ',"email":' || json_quote(NEW.email) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS vendors_delete_noted;
CREATE TRIGGER vendors_delete_noted AFTER DELETE ON vendors WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'vendors', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"name":' || json_quote(OLD.name) || ',"trade":' || json_quote(OLD.trade) || ',"phone":' || json_quote(OLD.phone) || ',"email":' || json_quote(OLD.email) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS stickers_insert_noted;
CREATE TRIGGER stickers_insert_noted AFTER INSERT ON stickers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'stickers', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"token":' || json_quote(NEW.token) || ',"is_on":' || json_quote(NEW.is_on) || ',"water_shutoff":' || json_quote(NEW.water_shutoff) || ',"breaker":' || json_quote(NEW.breaker) || ',"gas_shutoff":' || json_quote(NEW.gas_shutoff) || ',"emergency_phone":' || json_quote(NEW.emergency_phone) || ',"emergency_notes":' || json_quote(NEW.emergency_notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"trash_day":' || json_quote(NEW.trash_day) || ',"trash_notes":' || json_quote(NEW.trash_notes) || ',"wifi_name":' || json_quote(NEW.wifi_name) || ',"wifi_password":' || json_quote(NEW.wifi_password) || ',"parking":' || json_quote(NEW.parking) || ',"how_to_pay":' || json_quote(NEW.how_to_pay) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS stickers_update_noted;
CREATE TRIGGER stickers_update_noted AFTER UPDATE ON stickers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'stickers', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"token":' || json_quote(OLD.token) || ',"is_on":' || json_quote(OLD.is_on) || ',"water_shutoff":' || json_quote(OLD.water_shutoff) || ',"breaker":' || json_quote(OLD.breaker) || ',"gas_shutoff":' || json_quote(OLD.gas_shutoff) || ',"emergency_phone":' || json_quote(OLD.emergency_phone) || ',"emergency_notes":' || json_quote(OLD.emergency_notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"trash_day":' || json_quote(OLD.trash_day) || ',"trash_notes":' || json_quote(OLD.trash_notes) || ',"wifi_name":' || json_quote(OLD.wifi_name) || ',"wifi_password":' || json_quote(OLD.wifi_password) || ',"parking":' || json_quote(OLD.parking) || ',"how_to_pay":' || json_quote(OLD.how_to_pay) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"token":' || json_quote(NEW.token) || ',"is_on":' || json_quote(NEW.is_on) || ',"water_shutoff":' || json_quote(NEW.water_shutoff) || ',"breaker":' || json_quote(NEW.breaker) || ',"gas_shutoff":' || json_quote(NEW.gas_shutoff) || ',"emergency_phone":' || json_quote(NEW.emergency_phone) || ',"emergency_notes":' || json_quote(NEW.emergency_notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"trash_day":' || json_quote(NEW.trash_day) || ',"trash_notes":' || json_quote(NEW.trash_notes) || ',"wifi_name":' || json_quote(NEW.wifi_name) || ',"wifi_password":' || json_quote(NEW.wifi_password) || ',"parking":' || json_quote(NEW.parking) || ',"how_to_pay":' || json_quote(NEW.how_to_pay) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS stickers_delete_noted;
CREATE TRIGGER stickers_delete_noted AFTER DELETE ON stickers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'stickers', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"token":' || json_quote(OLD.token) || ',"is_on":' || json_quote(OLD.is_on) || ',"water_shutoff":' || json_quote(OLD.water_shutoff) || ',"breaker":' || json_quote(OLD.breaker) || ',"gas_shutoff":' || json_quote(OLD.gas_shutoff) || ',"emergency_phone":' || json_quote(OLD.emergency_phone) || ',"emergency_notes":' || json_quote(OLD.emergency_notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"trash_day":' || json_quote(OLD.trash_day) || ',"trash_notes":' || json_quote(OLD.trash_notes) || ',"wifi_name":' || json_quote(OLD.wifi_name) || ',"wifi_password":' || json_quote(OLD.wifi_password) || ',"parking":' || json_quote(OLD.parking) || ',"how_to_pay":' || json_quote(OLD.how_to_pay) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS repairs_insert_noted;
CREATE TRIGGER repairs_insert_noted AFTER INSERT ON repairs WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'repairs', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"title":' || json_quote(NEW.title) || ',"details":' || json_quote(NEW.details) || ',"job":' || json_quote(NEW.job) || ',"urgency":' || json_quote(NEW.urgency) || ',"vendor_id":' || json_quote(NEW.vendor_id) || ',"scheduled_on":' || json_quote(NEW.scheduled_on) || ',"arrival":' || json_quote(NEW.arrival) || ',"quote_cents":' || json_quote(NEW.quote_cents) || ',"done_on":' || json_quote(NEW.done_on) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"reported_by":' || json_quote(NEW.reported_by) || ',"reported_contact":' || json_quote(NEW.reported_contact) || ',"sticker_id":' || json_quote(NEW.sticker_id) || ',"is_unseen":' || json_quote(NEW.is_unseen) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS repairs_update_noted;
CREATE TRIGGER repairs_update_noted AFTER UPDATE ON repairs WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'repairs', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"title":' || json_quote(OLD.title) || ',"details":' || json_quote(OLD.details) || ',"job":' || json_quote(OLD.job) || ',"urgency":' || json_quote(OLD.urgency) || ',"vendor_id":' || json_quote(OLD.vendor_id) || ',"scheduled_on":' || json_quote(OLD.scheduled_on) || ',"arrival":' || json_quote(OLD.arrival) || ',"quote_cents":' || json_quote(OLD.quote_cents) || ',"done_on":' || json_quote(OLD.done_on) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"reported_by":' || json_quote(OLD.reported_by) || ',"reported_contact":' || json_quote(OLD.reported_contact) || ',"sticker_id":' || json_quote(OLD.sticker_id) || ',"is_unseen":' || json_quote(OLD.is_unseen) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"title":' || json_quote(NEW.title) || ',"details":' || json_quote(NEW.details) || ',"job":' || json_quote(NEW.job) || ',"urgency":' || json_quote(NEW.urgency) || ',"vendor_id":' || json_quote(NEW.vendor_id) || ',"scheduled_on":' || json_quote(NEW.scheduled_on) || ',"arrival":' || json_quote(NEW.arrival) || ',"quote_cents":' || json_quote(NEW.quote_cents) || ',"done_on":' || json_quote(NEW.done_on) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"reported_by":' || json_quote(NEW.reported_by) || ',"reported_contact":' || json_quote(NEW.reported_contact) || ',"sticker_id":' || json_quote(NEW.sticker_id) || ',"is_unseen":' || json_quote(NEW.is_unseen) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS repairs_delete_noted;
CREATE TRIGGER repairs_delete_noted AFTER DELETE ON repairs WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'repairs', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"title":' || json_quote(OLD.title) || ',"details":' || json_quote(OLD.details) || ',"job":' || json_quote(OLD.job) || ',"urgency":' || json_quote(OLD.urgency) || ',"vendor_id":' || json_quote(OLD.vendor_id) || ',"scheduled_on":' || json_quote(OLD.scheduled_on) || ',"arrival":' || json_quote(OLD.arrival) || ',"quote_cents":' || json_quote(OLD.quote_cents) || ',"done_on":' || json_quote(OLD.done_on) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"reported_by":' || json_quote(OLD.reported_by) || ',"reported_contact":' || json_quote(OLD.reported_contact) || ',"sticker_id":' || json_quote(OLD.sticker_id) || ',"is_unseen":' || json_quote(OLD.is_unseen) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS leases_insert_noted;
CREATE TRIGGER leases_insert_noted AFTER INSERT ON leases WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'leases', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"tenants_json":' || json_quote(NEW.tenants_json) || ',"starts_on":' || json_quote(NEW.starts_on) || ',"ends_on":' || json_quote(NEW.ends_on) || ',"rent_cents":' || json_quote(NEW.rent_cents) || ',"due_day":' || json_quote(NEW.due_day) || ',"count_from":' || json_quote(NEW.count_from) || ',"grace_days":' || json_quote(NEW.grace_days) || ',"deposit_cents":' || json_quote(NEW.deposit_cents) || ',"renews_id":' || json_quote(NEW.renews_id) || ',"rekeyed_on":' || json_quote(NEW.rekeyed_on) || ',"moved_out_on":' || json_quote(NEW.moved_out_on) || ',"forwarding_address":' || json_quote(NEW.forwarding_address) || ',"deposit_settled_on":' || json_quote(NEW.deposit_settled_on) || ',"deductions_json":' || json_quote(NEW.deductions_json) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS leases_update_noted;
CREATE TRIGGER leases_update_noted AFTER UPDATE ON leases WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'leases', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"tenants_json":' || json_quote(OLD.tenants_json) || ',"starts_on":' || json_quote(OLD.starts_on) || ',"ends_on":' || json_quote(OLD.ends_on) || ',"rent_cents":' || json_quote(OLD.rent_cents) || ',"due_day":' || json_quote(OLD.due_day) || ',"count_from":' || json_quote(OLD.count_from) || ',"grace_days":' || json_quote(OLD.grace_days) || ',"deposit_cents":' || json_quote(OLD.deposit_cents) || ',"renews_id":' || json_quote(OLD.renews_id) || ',"rekeyed_on":' || json_quote(OLD.rekeyed_on) || ',"moved_out_on":' || json_quote(OLD.moved_out_on) || ',"forwarding_address":' || json_quote(OLD.forwarding_address) || ',"deposit_settled_on":' || json_quote(OLD.deposit_settled_on) || ',"deductions_json":' || json_quote(OLD.deductions_json) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"tenants_json":' || json_quote(NEW.tenants_json) || ',"starts_on":' || json_quote(NEW.starts_on) || ',"ends_on":' || json_quote(NEW.ends_on) || ',"rent_cents":' || json_quote(NEW.rent_cents) || ',"due_day":' || json_quote(NEW.due_day) || ',"count_from":' || json_quote(NEW.count_from) || ',"grace_days":' || json_quote(NEW.grace_days) || ',"deposit_cents":' || json_quote(NEW.deposit_cents) || ',"renews_id":' || json_quote(NEW.renews_id) || ',"rekeyed_on":' || json_quote(NEW.rekeyed_on) || ',"moved_out_on":' || json_quote(NEW.moved_out_on) || ',"forwarding_address":' || json_quote(NEW.forwarding_address) || ',"deposit_settled_on":' || json_quote(NEW.deposit_settled_on) || ',"deductions_json":' || json_quote(NEW.deductions_json) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS leases_delete_noted;
CREATE TRIGGER leases_delete_noted AFTER DELETE ON leases WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'leases', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"tenants_json":' || json_quote(OLD.tenants_json) || ',"starts_on":' || json_quote(OLD.starts_on) || ',"ends_on":' || json_quote(OLD.ends_on) || ',"rent_cents":' || json_quote(OLD.rent_cents) || ',"due_day":' || json_quote(OLD.due_day) || ',"count_from":' || json_quote(OLD.count_from) || ',"grace_days":' || json_quote(OLD.grace_days) || ',"deposit_cents":' || json_quote(OLD.deposit_cents) || ',"renews_id":' || json_quote(OLD.renews_id) || ',"rekeyed_on":' || json_quote(OLD.rekeyed_on) || ',"moved_out_on":' || json_quote(OLD.moved_out_on) || ',"forwarding_address":' || json_quote(OLD.forwarding_address) || ',"deposit_settled_on":' || json_quote(OLD.deposit_settled_on) || ',"deductions_json":' || json_quote(OLD.deductions_json) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS rent_entries_insert_noted;
CREATE TRIGGER rent_entries_insert_noted AFTER INSERT ON rent_entries WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'rent_entries', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"kind":' || json_quote(NEW.kind) || ',"happened_on":' || json_quote(NEW.happened_on) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"note":' || json_quote(NEW.note) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS rent_entries_update_noted;
CREATE TRIGGER rent_entries_update_noted AFTER UPDATE ON rent_entries WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'rent_entries', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"kind":' || json_quote(OLD.kind) || ',"happened_on":' || json_quote(OLD.happened_on) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"note":' || json_quote(OLD.note) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"kind":' || json_quote(NEW.kind) || ',"happened_on":' || json_quote(NEW.happened_on) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"note":' || json_quote(NEW.note) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS rent_entries_delete_noted;
CREATE TRIGGER rent_entries_delete_noted AFTER DELETE ON rent_entries WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'rent_entries', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"kind":' || json_quote(OLD.kind) || ',"happened_on":' || json_quote(OLD.happened_on) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"note":' || json_quote(OLD.note) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS bank_lines_insert_noted;
CREATE TRIGGER bank_lines_insert_noted AFTER INSERT ON bank_lines WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'bank_lines', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"posted_on":' || json_quote(NEW.posted_on) || ',"description":' || json_quote(NEW.description) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"occurrence":' || json_quote(NEW.occurrence) || ',"rent_entry_id":' || json_quote(NEW.rent_entry_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"is_ignored":' || json_quote(NEW.is_ignored) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS bank_lines_update_noted;
CREATE TRIGGER bank_lines_update_noted AFTER UPDATE ON bank_lines WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'bank_lines', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"posted_on":' || json_quote(OLD.posted_on) || ',"description":' || json_quote(OLD.description) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"occurrence":' || json_quote(OLD.occurrence) || ',"rent_entry_id":' || json_quote(OLD.rent_entry_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"is_ignored":' || json_quote(OLD.is_ignored) || ',"created_at":' || json_quote(OLD.created_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"posted_on":' || json_quote(NEW.posted_on) || ',"description":' || json_quote(NEW.description) || ',"amount_cents":' || json_quote(NEW.amount_cents) || ',"occurrence":' || json_quote(NEW.occurrence) || ',"rent_entry_id":' || json_quote(NEW.rent_entry_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"is_ignored":' || json_quote(NEW.is_ignored) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS bank_lines_delete_noted;
CREATE TRIGGER bank_lines_delete_noted AFTER DELETE ON bank_lines WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'bank_lines', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"posted_on":' || json_quote(OLD.posted_on) || ',"description":' || json_quote(OLD.description) || ',"amount_cents":' || json_quote(OLD.amount_cents) || ',"occurrence":' || json_quote(OLD.occurrence) || ',"rent_entry_id":' || json_quote(OLD.rent_entry_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"is_ignored":' || json_quote(OLD.is_ignored) || ',"created_at":' || json_quote(OLD.created_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS messages_insert_noted;
CREATE TRIGGER messages_insert_noted AFTER INSERT ON messages WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'messages', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"subject":' || json_quote(NEW.subject) || ',"body":' || json_quote(NEW.body) || ',"to_json":' || json_quote(NEW.to_json) || ',"agent_name":' || json_quote(NEW.agent_name) || ',"created_at":' || json_quote(NEW.created_at) || ',"sent_at":' || json_quote(NEW.sent_at) || ',"sent_by":' || json_quote(NEW.sent_by) || ',"phones_json":' || json_quote(NEW.phones_json) || ',"is_text":' || json_quote(NEW.is_text) || ',"about_freeze":' || json_quote(NEW.about_freeze) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS messages_update_noted;
CREATE TRIGGER messages_update_noted AFTER UPDATE ON messages WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'messages', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"subject":' || json_quote(OLD.subject) || ',"body":' || json_quote(OLD.body) || ',"to_json":' || json_quote(OLD.to_json) || ',"agent_name":' || json_quote(OLD.agent_name) || ',"created_at":' || json_quote(OLD.created_at) || ',"sent_at":' || json_quote(OLD.sent_at) || ',"sent_by":' || json_quote(OLD.sent_by) || ',"phones_json":' || json_quote(OLD.phones_json) || ',"is_text":' || json_quote(OLD.is_text) || ',"about_freeze":' || json_quote(OLD.about_freeze) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"subject":' || json_quote(NEW.subject) || ',"body":' || json_quote(NEW.body) || ',"to_json":' || json_quote(NEW.to_json) || ',"agent_name":' || json_quote(NEW.agent_name) || ',"created_at":' || json_quote(NEW.created_at) || ',"sent_at":' || json_quote(NEW.sent_at) || ',"sent_by":' || json_quote(NEW.sent_by) || ',"phones_json":' || json_quote(NEW.phones_json) || ',"is_text":' || json_quote(NEW.is_text) || ',"about_freeze":' || json_quote(NEW.about_freeze) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS messages_delete_noted;
CREATE TRIGGER messages_delete_noted AFTER DELETE ON messages WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'messages', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"subject":' || json_quote(OLD.subject) || ',"body":' || json_quote(OLD.body) || ',"to_json":' || json_quote(OLD.to_json) || ',"agent_name":' || json_quote(OLD.agent_name) || ',"created_at":' || json_quote(OLD.created_at) || ',"sent_at":' || json_quote(OLD.sent_at) || ',"sent_by":' || json_quote(OLD.sent_by) || ',"phones_json":' || json_quote(OLD.phones_json) || ',"is_text":' || json_quote(OLD.is_text) || ',"about_freeze":' || json_quote(OLD.about_freeze) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS condition_notes_insert_noted;
CREATE TRIGGER condition_notes_insert_noted AFTER INSERT ON condition_notes WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'condition_notes', NULL, '{"lease_id":' || json_quote(NEW.lease_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"moment":' || json_quote(NEW.moment) || ',"room":' || json_quote(NEW.room) || ',"note":' || json_quote(NEW.note) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS condition_notes_update_noted;
CREATE TRIGGER condition_notes_update_noted AFTER UPDATE ON condition_notes WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'condition_notes', '{"lease_id":' || json_quote(OLD.lease_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"moment":' || json_quote(OLD.moment) || ',"room":' || json_quote(OLD.room) || ',"note":' || json_quote(OLD.note) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"lease_id":' || json_quote(NEW.lease_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"moment":' || json_quote(NEW.moment) || ',"room":' || json_quote(NEW.room) || ',"note":' || json_quote(NEW.note) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS condition_notes_delete_noted;
CREATE TRIGGER condition_notes_delete_noted AFTER DELETE ON condition_notes WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'condition_notes', '{"lease_id":' || json_quote(OLD.lease_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"moment":' || json_quote(OLD.moment) || ',"room":' || json_quote(OLD.room) || ',"note":' || json_quote(OLD.note) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS tax_settings_insert_noted;
CREATE TRIGGER tax_settings_insert_noted AFTER INSERT ON tax_settings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'tax_settings', NULL, '{"property_id":' || json_quote(NEW.property_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"county":' || json_quote(NEW.county) || ',"county_account":' || json_quote(NEW.county_account) || ',"tax_rate":' || json_quote(NEW.tax_rate) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"lender_pays":' || json_quote(NEW.lender_pays) || ',"billed_year":' || json_quote(NEW.billed_year) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS tax_settings_update_noted;
CREATE TRIGGER tax_settings_update_noted AFTER UPDATE ON tax_settings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'tax_settings', '{"property_id":' || json_quote(OLD.property_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"county":' || json_quote(OLD.county) || ',"county_account":' || json_quote(OLD.county_account) || ',"tax_rate":' || json_quote(OLD.tax_rate) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"lender_pays":' || json_quote(OLD.lender_pays) || ',"billed_year":' || json_quote(OLD.billed_year) || '}', '{"property_id":' || json_quote(NEW.property_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"county":' || json_quote(NEW.county) || ',"county_account":' || json_quote(NEW.county_account) || ',"tax_rate":' || json_quote(NEW.tax_rate) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"lender_pays":' || json_quote(NEW.lender_pays) || ',"billed_year":' || json_quote(NEW.billed_year) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS tax_settings_delete_noted;
CREATE TRIGGER tax_settings_delete_noted AFTER DELETE ON tax_settings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'tax_settings', '{"property_id":' || json_quote(OLD.property_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"county":' || json_quote(OLD.county) || ',"county_account":' || json_quote(OLD.county_account) || ',"tax_rate":' || json_quote(OLD.tax_rate) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"lender_pays":' || json_quote(OLD.lender_pays) || ',"billed_year":' || json_quote(OLD.billed_year) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS protests_insert_noted;
CREATE TRIGGER protests_insert_noted AFTER INSERT ON protests WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'protests', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"tax_year":' || json_quote(NEW.tax_year) || ',"status":' || json_quote(NEW.status) || ',"notice_date":' || json_quote(NEW.notice_date) || ',"notice_value_cents":' || json_quote(NEW.notice_value_cents) || ',"opinion_value_cents":' || json_quote(NEW.opinion_value_cents) || ',"filed_on":' || json_quote(NEW.filed_on) || ',"hearing_at":' || json_quote(NEW.hearing_at) || ',"result_value_cents":' || json_quote(NEW.result_value_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS protests_update_noted;
CREATE TRIGGER protests_update_noted AFTER UPDATE ON protests WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'protests', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"tax_year":' || json_quote(OLD.tax_year) || ',"status":' || json_quote(OLD.status) || ',"notice_date":' || json_quote(OLD.notice_date) || ',"notice_value_cents":' || json_quote(OLD.notice_value_cents) || ',"opinion_value_cents":' || json_quote(OLD.opinion_value_cents) || ',"filed_on":' || json_quote(OLD.filed_on) || ',"hearing_at":' || json_quote(OLD.hearing_at) || ',"result_value_cents":' || json_quote(OLD.result_value_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"tax_year":' || json_quote(NEW.tax_year) || ',"status":' || json_quote(NEW.status) || ',"notice_date":' || json_quote(NEW.notice_date) || ',"notice_value_cents":' || json_quote(NEW.notice_value_cents) || ',"opinion_value_cents":' || json_quote(NEW.opinion_value_cents) || ',"filed_on":' || json_quote(NEW.filed_on) || ',"hearing_at":' || json_quote(NEW.hearing_at) || ',"result_value_cents":' || json_quote(NEW.result_value_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS protests_delete_noted;
CREATE TRIGGER protests_delete_noted AFTER DELETE ON protests WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'protests', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"tax_year":' || json_quote(OLD.tax_year) || ',"status":' || json_quote(OLD.status) || ',"notice_date":' || json_quote(OLD.notice_date) || ',"notice_value_cents":' || json_quote(OLD.notice_value_cents) || ',"opinion_value_cents":' || json_quote(OLD.opinion_value_cents) || ',"filed_on":' || json_quote(OLD.filed_on) || ',"hearing_at":' || json_quote(OLD.hearing_at) || ',"result_value_cents":' || json_quote(OLD.result_value_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS files_insert_noted;
CREATE TRIGGER files_insert_noted AFTER INSERT ON files WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'files', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"account_id":' || json_quote(NEW.account_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"kind":' || json_quote(NEW.kind) || ',"name":' || json_quote(NEW.name) || ',"content_type":' || json_quote(NEW.content_type) || ',"size_bytes":' || json_quote(NEW.size_bytes) || ',"created_at":' || json_quote(NEW.created_at) || ',"repair_id":' || json_quote(NEW.repair_id) || ',"emailed_by":' || json_quote(NEW.emailed_by) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"moment":' || json_quote(NEW.moment) || ',"room":' || json_quote(NEW.room) || ',"read_json":' || json_quote(NEW.read_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS files_update_noted;
CREATE TRIGGER files_update_noted AFTER UPDATE ON files WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'files', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"account_id":' || json_quote(OLD.account_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"kind":' || json_quote(OLD.kind) || ',"name":' || json_quote(OLD.name) || ',"content_type":' || json_quote(OLD.content_type) || ',"size_bytes":' || json_quote(OLD.size_bytes) || ',"created_at":' || json_quote(OLD.created_at) || ',"repair_id":' || json_quote(OLD.repair_id) || ',"emailed_by":' || json_quote(OLD.emailed_by) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"moment":' || json_quote(OLD.moment) || ',"room":' || json_quote(OLD.room) || ',"read_json":' || json_quote(OLD.read_json) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"account_id":' || json_quote(NEW.account_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"expense_id":' || json_quote(NEW.expense_id) || ',"kind":' || json_quote(NEW.kind) || ',"name":' || json_quote(NEW.name) || ',"content_type":' || json_quote(NEW.content_type) || ',"size_bytes":' || json_quote(NEW.size_bytes) || ',"created_at":' || json_quote(NEW.created_at) || ',"repair_id":' || json_quote(NEW.repair_id) || ',"emailed_by":' || json_quote(NEW.emailed_by) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"moment":' || json_quote(NEW.moment) || ',"room":' || json_quote(NEW.room) || ',"read_json":' || json_quote(NEW.read_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS files_delete_noted;
CREATE TRIGGER files_delete_noted AFTER DELETE ON files WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'files', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"account_id":' || json_quote(OLD.account_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"expense_id":' || json_quote(OLD.expense_id) || ',"kind":' || json_quote(OLD.kind) || ',"name":' || json_quote(OLD.name) || ',"content_type":' || json_quote(OLD.content_type) || ',"size_bytes":' || json_quote(OLD.size_bytes) || ',"created_at":' || json_quote(OLD.created_at) || ',"repair_id":' || json_quote(OLD.repair_id) || ',"emailed_by":' || json_quote(OLD.emailed_by) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"moment":' || json_quote(OLD.moment) || ',"room":' || json_quote(OLD.room) || ',"read_json":' || json_quote(OLD.read_json) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS listings_insert_noted;
CREATE TRIGGER listings_insert_noted AFTER INSERT ON listings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listings', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"status":' || json_quote(NEW.status) || ',"headline":' || json_quote(NEW.headline) || ',"description":' || json_quote(NEW.description) || ',"rent_cents":' || json_quote(NEW.rent_cents) || ',"deposit_cents":' || json_quote(NEW.deposit_cents) || ',"available_on":' || json_quote(NEW.available_on) || ',"lease_months":' || json_quote(NEW.lease_months) || ',"pets":' || json_quote(NEW.pets) || ',"parking":' || json_quote(NEW.parking) || ',"laundry":' || json_quote(NEW.laundry) || ',"utilities_included":' || json_quote(NEW.utilities_included) || ',"other_facts":' || json_quote(NEW.other_facts) || ',"contact":' || json_quote(NEW.contact) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listings_update_noted;
CREATE TRIGGER listings_update_noted AFTER UPDATE ON listings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"status":' || json_quote(OLD.status) || ',"headline":' || json_quote(OLD.headline) || ',"description":' || json_quote(OLD.description) || ',"rent_cents":' || json_quote(OLD.rent_cents) || ',"deposit_cents":' || json_quote(OLD.deposit_cents) || ',"available_on":' || json_quote(OLD.available_on) || ',"lease_months":' || json_quote(OLD.lease_months) || ',"pets":' || json_quote(OLD.pets) || ',"parking":' || json_quote(OLD.parking) || ',"laundry":' || json_quote(OLD.laundry) || ',"utilities_included":' || json_quote(OLD.utilities_included) || ',"other_facts":' || json_quote(OLD.other_facts) || ',"contact":' || json_quote(OLD.contact) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"status":' || json_quote(NEW.status) || ',"headline":' || json_quote(NEW.headline) || ',"description":' || json_quote(NEW.description) || ',"rent_cents":' || json_quote(NEW.rent_cents) || ',"deposit_cents":' || json_quote(NEW.deposit_cents) || ',"available_on":' || json_quote(NEW.available_on) || ',"lease_months":' || json_quote(NEW.lease_months) || ',"pets":' || json_quote(NEW.pets) || ',"parking":' || json_quote(NEW.parking) || ',"laundry":' || json_quote(NEW.laundry) || ',"utilities_included":' || json_quote(NEW.utilities_included) || ',"other_facts":' || json_quote(NEW.other_facts) || ',"contact":' || json_quote(NEW.contact) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listings_delete_noted;
CREATE TRIGGER listings_delete_noted AFTER DELETE ON listings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"status":' || json_quote(OLD.status) || ',"headline":' || json_quote(OLD.headline) || ',"description":' || json_quote(OLD.description) || ',"rent_cents":' || json_quote(OLD.rent_cents) || ',"deposit_cents":' || json_quote(OLD.deposit_cents) || ',"available_on":' || json_quote(OLD.available_on) || ',"lease_months":' || json_quote(OLD.lease_months) || ',"pets":' || json_quote(OLD.pets) || ',"parking":' || json_quote(OLD.parking) || ',"laundry":' || json_quote(OLD.laundry) || ',"utilities_included":' || json_quote(OLD.utilities_included) || ',"other_facts":' || json_quote(OLD.other_facts) || ',"contact":' || json_quote(OLD.contact) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS listing_photos_insert_noted;
CREATE TRIGGER listing_photos_insert_noted AFTER INSERT ON listing_photos WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listing_photos', NULL, '{"listing_id":' || json_quote(NEW.listing_id) || ',"file_id":' || json_quote(NEW.file_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"position":' || json_quote(NEW.position) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listing_photos_update_noted;
CREATE TRIGGER listing_photos_update_noted AFTER UPDATE ON listing_photos WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listing_photos', '{"listing_id":' || json_quote(OLD.listing_id) || ',"file_id":' || json_quote(OLD.file_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"position":' || json_quote(OLD.position) || '}', '{"listing_id":' || json_quote(NEW.listing_id) || ',"file_id":' || json_quote(NEW.file_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"position":' || json_quote(NEW.position) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listing_photos_delete_noted;
CREATE TRIGGER listing_photos_delete_noted AFTER DELETE ON listing_photos WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listing_photos', '{"listing_id":' || json_quote(OLD.listing_id) || ',"file_id":' || json_quote(OLD.file_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"position":' || json_quote(OLD.position) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS listing_posts_insert_noted;
CREATE TRIGGER listing_posts_insert_noted AFTER INSERT ON listing_posts WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listing_posts', NULL, '{"id":' || json_quote(NEW.id) || ',"listing_id":' || json_quote(NEW.listing_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"site":' || json_quote(NEW.site) || ',"url":' || json_quote(NEW.url) || ',"posted_on":' || json_quote(NEW.posted_on) || ',"taken_down_on":' || json_quote(NEW.taken_down_on) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listing_posts_update_noted;
CREATE TRIGGER listing_posts_update_noted AFTER UPDATE ON listing_posts WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listing_posts', '{"id":' || json_quote(OLD.id) || ',"listing_id":' || json_quote(OLD.listing_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"site":' || json_quote(OLD.site) || ',"url":' || json_quote(OLD.url) || ',"posted_on":' || json_quote(OLD.posted_on) || ',"taken_down_on":' || json_quote(OLD.taken_down_on) || '}', '{"id":' || json_quote(NEW.id) || ',"listing_id":' || json_quote(NEW.listing_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"site":' || json_quote(NEW.site) || ',"url":' || json_quote(NEW.url) || ',"posted_on":' || json_quote(NEW.posted_on) || ',"taken_down_on":' || json_quote(NEW.taken_down_on) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listing_posts_delete_noted;
CREATE TRIGGER listing_posts_delete_noted AFTER DELETE ON listing_posts WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listing_posts', '{"id":' || json_quote(OLD.id) || ',"listing_id":' || json_quote(OLD.listing_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"site":' || json_quote(OLD.site) || ',"url":' || json_quote(OLD.url) || ',"posted_on":' || json_quote(OLD.posted_on) || ',"taken_down_on":' || json_quote(OLD.taken_down_on) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS house_rules_insert_noted;
CREATE TRIGGER house_rules_insert_noted AFTER INSERT ON house_rules WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rules', NULL, '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"reminder_days":' || json_quote(NEW.reminder_days) || ',"repair_limit_cents":' || json_quote(NEW.repair_limit_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"warns_of_freeze":' || json_quote(NEW.warns_of_freeze) || ',"tells_of_visits":' || json_quote(NEW.tells_of_visits) || ',"set_by":' || json_quote(NEW.set_by) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS house_rules_update_noted;
CREATE TRIGGER house_rules_update_noted AFTER UPDATE ON house_rules WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rules', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"reminder_days":' || json_quote(OLD.reminder_days) || ',"repair_limit_cents":' || json_quote(OLD.repair_limit_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"warns_of_freeze":' || json_quote(OLD.warns_of_freeze) || ',"tells_of_visits":' || json_quote(OLD.tells_of_visits) || ',"set_by":' || json_quote(OLD.set_by) || '}', '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"reminder_days":' || json_quote(NEW.reminder_days) || ',"repair_limit_cents":' || json_quote(NEW.repair_limit_cents) || ',"notes":' || json_quote(NEW.notes) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"warns_of_freeze":' || json_quote(NEW.warns_of_freeze) || ',"tells_of_visits":' || json_quote(NEW.tells_of_visits) || ',"set_by":' || json_quote(NEW.set_by) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS house_rules_delete_noted;
CREATE TRIGGER house_rules_delete_noted AFTER DELETE ON house_rules WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rules', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"reminder_days":' || json_quote(OLD.reminder_days) || ',"repair_limit_cents":' || json_quote(OLD.repair_limit_cents) || ',"notes":' || json_quote(OLD.notes) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"warns_of_freeze":' || json_quote(OLD.warns_of_freeze) || ',"tells_of_visits":' || json_quote(OLD.tells_of_visits) || ',"set_by":' || json_quote(OLD.set_by) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS house_rule_vendors_insert_noted;
CREATE TRIGGER house_rule_vendors_insert_noted AFTER INSERT ON house_rule_vendors WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rule_vendors', NULL, '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"vendor_id":' || json_quote(NEW.vendor_id) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS house_rule_vendors_update_noted;
CREATE TRIGGER house_rule_vendors_update_noted AFTER UPDATE ON house_rule_vendors WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rule_vendors', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"vendor_id":' || json_quote(OLD.vendor_id) || '}', '{"cluster_id":' || json_quote(NEW.cluster_id) || ',"vendor_id":' || json_quote(NEW.vendor_id) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS house_rule_vendors_delete_noted;
CREATE TRIGGER house_rule_vendors_delete_noted AFTER DELETE ON house_rule_vendors WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'house_rule_vendors', '{"cluster_id":' || json_quote(OLD.cluster_id) || ',"vendor_id":' || json_quote(OLD.vendor_id) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS drafts_insert_noted;
CREATE TRIGGER drafts_insert_noted AFTER INSERT ON drafts WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'drafts', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"kind":' || json_quote(NEW.kind) || ',"source":' || json_quote(NEW.source) || ',"property":' || json_quote(NEW.property) || ',"record_json":' || json_quote(NEW.record_json) || ',"agent_name":' || json_quote(NEW.agent_name) || ',"created_at":' || json_quote(NEW.created_at) || ',"is_taken":' || json_quote(NEW.is_taken) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS drafts_update_noted;
CREATE TRIGGER drafts_update_noted AFTER UPDATE ON drafts WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'drafts', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"kind":' || json_quote(OLD.kind) || ',"source":' || json_quote(OLD.source) || ',"property":' || json_quote(OLD.property) || ',"record_json":' || json_quote(OLD.record_json) || ',"agent_name":' || json_quote(OLD.agent_name) || ',"created_at":' || json_quote(OLD.created_at) || ',"is_taken":' || json_quote(OLD.is_taken) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"kind":' || json_quote(NEW.kind) || ',"source":' || json_quote(NEW.source) || ',"property":' || json_quote(NEW.property) || ',"record_json":' || json_quote(NEW.record_json) || ',"agent_name":' || json_quote(NEW.agent_name) || ',"created_at":' || json_quote(NEW.created_at) || ',"is_taken":' || json_quote(NEW.is_taken) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS drafts_delete_noted;
CREATE TRIGGER drafts_delete_noted AFTER DELETE ON drafts WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'drafts', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"kind":' || json_quote(OLD.kind) || ',"source":' || json_quote(OLD.source) || ',"property":' || json_quote(OLD.property) || ',"record_json":' || json_quote(OLD.record_json) || ',"agent_name":' || json_quote(OLD.agent_name) || ',"created_at":' || json_quote(OLD.created_at) || ',"is_taken":' || json_quote(OLD.is_taken) || '}', NULL FROM noting;
END;
