-- One sign for the yard of a property, for good. Whoever scans it sees what is for rent there now. The code is on a
-- street, so it isn't a secret.
CREATE TABLE yard_signs (
  property_id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX yard_signs_cluster ON yard_signs (cluster_id);

-- 1 while available_on is only about when it will be ready.
ALTER TABLE listings ADD COLUMN is_guess INTEGER NOT NULL DEFAULT 0;
-- 1 while the sign shows this ad and people can apply.
ALTER TABLE listings ADD COLUMN is_open INTEGER NOT NULL DEFAULT 0;
-- How the owner chooses, the same for everyone who applies. As HomeRules in src/shared/applying.ts.
ALTER TABLE listings ADD COLUMN rules_json TEXT;
-- Goes up each time the ad goes back on the sign. Whoever applied before that isn't in line anymore, except for the
-- ones who came lately and still wait.
ALTER TABLE listings ADD COLUMN round INTEGER NOT NULL DEFAULT 1;

-- Adults who want to live there together. They get one answer.
CREATE TABLE applications (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  -- As listings.round when they applied.
  round INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'yes', 'no', 'taken_back')),
  -- What the ad and the rules said when they applied. As AdTerms in src/shared/applying.ts.
  terms_json TEXT NOT NULL,
  move_in_on TEXT,
  people INTEGER NOT NULL,
  pets TEXT,
  created_at TEXT NOT NULL,
  -- When the last of them was done. The 7 days for an answer start here.
  finished_at TEXT,
  answered_at TEXT,
  -- What the owner answered. As ApplicationAnswer in src/shared/applying.ts.
  answer_json TEXT,
  UNIQUE (id, cluster_id),
  FOREIGN KEY (listing_id, cluster_id) REFERENCES listings (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX applications_listing ON applications (listing_id);
CREATE INDEX applications_cluster ON applications (cluster_id);

CREATE TABLE applicants (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  cluster_id TEXT NOT NULL,
  -- 0 for whoever started it.
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  -- Of the link that opens their own part.
  token_hash TEXT UNIQUE,
  -- What they wrote. As AboutApplicant in src/shared/applying.ts. Null until they are done.
  about_json TEXT,
  -- Word for word what they signed, as a Paper in src/shared/papers/paper.ts.
  paper_json TEXT,
  signed_at TEXT,
  typed_name TEXT,
  consent_version TEXT,
  ip TEXT,
  browser TEXT,
  -- What the owner checked, and when: {"id":"2027-01-03"}. As ApplicantChecks in src/shared/applying.ts.
  checks_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (application_id, cluster_id) REFERENCES applications (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX applicants_application ON applicants (application_id);
CREATE INDEX applicants_cluster ON applicants (cluster_id);

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS yard_signs_insert_noted;
CREATE TRIGGER yard_signs_insert_noted AFTER INSERT ON yard_signs WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'yard_signs', NULL, '{"property_id":' || json_quote(NEW.property_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"code":' || json_quote(NEW.code) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS yard_signs_update_noted;
CREATE TRIGGER yard_signs_update_noted AFTER UPDATE ON yard_signs WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'yard_signs', '{"property_id":' || json_quote(OLD.property_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"code":' || json_quote(OLD.code) || ',"created_at":' || json_quote(OLD.created_at) || '}', '{"property_id":' || json_quote(NEW.property_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"code":' || json_quote(NEW.code) || ',"created_at":' || json_quote(NEW.created_at) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS yard_signs_delete_noted;
CREATE TRIGGER yard_signs_delete_noted AFTER DELETE ON yard_signs WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'yard_signs', '{"property_id":' || json_quote(OLD.property_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"code":' || json_quote(OLD.code) || ',"created_at":' || json_quote(OLD.created_at) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS listings_insert_noted;
CREATE TRIGGER listings_insert_noted AFTER INSERT ON listings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listings', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"status":' || json_quote(NEW.status) || ',"headline":' || json_quote(NEW.headline) || ',"description":' || json_quote(NEW.description) || ',"rent_cents":' || json_quote(NEW.rent_cents) || ',"deposit_cents":' || json_quote(NEW.deposit_cents) || ',"available_on":' || json_quote(NEW.available_on) || ',"lease_months":' || json_quote(NEW.lease_months) || ',"pets":' || json_quote(NEW.pets) || ',"parking":' || json_quote(NEW.parking) || ',"laundry":' || json_quote(NEW.laundry) || ',"utilities_included":' || json_quote(NEW.utilities_included) || ',"other_facts":' || json_quote(NEW.other_facts) || ',"contact":' || json_quote(NEW.contact) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"is_guess":' || json_quote(NEW.is_guess) || ',"is_open":' || json_quote(NEW.is_open) || ',"rules_json":' || json_quote(NEW.rules_json) || ',"round":' || json_quote(NEW.round) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listings_update_noted;
CREATE TRIGGER listings_update_noted AFTER UPDATE ON listings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"status":' || json_quote(OLD.status) || ',"headline":' || json_quote(OLD.headline) || ',"description":' || json_quote(OLD.description) || ',"rent_cents":' || json_quote(OLD.rent_cents) || ',"deposit_cents":' || json_quote(OLD.deposit_cents) || ',"available_on":' || json_quote(OLD.available_on) || ',"lease_months":' || json_quote(OLD.lease_months) || ',"pets":' || json_quote(OLD.pets) || ',"parking":' || json_quote(OLD.parking) || ',"laundry":' || json_quote(OLD.laundry) || ',"utilities_included":' || json_quote(OLD.utilities_included) || ',"other_facts":' || json_quote(OLD.other_facts) || ',"contact":' || json_quote(OLD.contact) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"is_guess":' || json_quote(OLD.is_guess) || ',"is_open":' || json_quote(OLD.is_open) || ',"rules_json":' || json_quote(OLD.rules_json) || ',"round":' || json_quote(OLD.round) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"unit_id":' || json_quote(NEW.unit_id) || ',"status":' || json_quote(NEW.status) || ',"headline":' || json_quote(NEW.headline) || ',"description":' || json_quote(NEW.description) || ',"rent_cents":' || json_quote(NEW.rent_cents) || ',"deposit_cents":' || json_quote(NEW.deposit_cents) || ',"available_on":' || json_quote(NEW.available_on) || ',"lease_months":' || json_quote(NEW.lease_months) || ',"pets":' || json_quote(NEW.pets) || ',"parking":' || json_quote(NEW.parking) || ',"laundry":' || json_quote(NEW.laundry) || ',"utilities_included":' || json_quote(NEW.utilities_included) || ',"other_facts":' || json_quote(NEW.other_facts) || ',"contact":' || json_quote(NEW.contact) || ',"created_at":' || json_quote(NEW.created_at) || ',"updated_at":' || json_quote(NEW.updated_at) || ',"is_guess":' || json_quote(NEW.is_guess) || ',"is_open":' || json_quote(NEW.is_open) || ',"rules_json":' || json_quote(NEW.rules_json) || ',"round":' || json_quote(NEW.round) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS listings_delete_noted;
CREATE TRIGGER listings_delete_noted AFTER DELETE ON listings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'listings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"unit_id":' || json_quote(OLD.unit_id) || ',"status":' || json_quote(OLD.status) || ',"headline":' || json_quote(OLD.headline) || ',"description":' || json_quote(OLD.description) || ',"rent_cents":' || json_quote(OLD.rent_cents) || ',"deposit_cents":' || json_quote(OLD.deposit_cents) || ',"available_on":' || json_quote(OLD.available_on) || ',"lease_months":' || json_quote(OLD.lease_months) || ',"pets":' || json_quote(OLD.pets) || ',"parking":' || json_quote(OLD.parking) || ',"laundry":' || json_quote(OLD.laundry) || ',"utilities_included":' || json_quote(OLD.utilities_included) || ',"other_facts":' || json_quote(OLD.other_facts) || ',"contact":' || json_quote(OLD.contact) || ',"created_at":' || json_quote(OLD.created_at) || ',"updated_at":' || json_quote(OLD.updated_at) || ',"is_guess":' || json_quote(OLD.is_guess) || ',"is_open":' || json_quote(OLD.is_open) || ',"rules_json":' || json_quote(OLD.rules_json) || ',"round":' || json_quote(OLD.round) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS applications_insert_noted;
CREATE TRIGGER applications_insert_noted AFTER INSERT ON applications WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'applications', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"listing_id":' || json_quote(NEW.listing_id) || ',"round":' || json_quote(NEW.round) || ',"status":' || json_quote(NEW.status) || ',"terms_json":' || json_quote(NEW.terms_json) || ',"move_in_on":' || json_quote(NEW.move_in_on) || ',"people":' || json_quote(NEW.people) || ',"pets":' || json_quote(NEW.pets) || ',"created_at":' || json_quote(NEW.created_at) || ',"finished_at":' || json_quote(NEW.finished_at) || ',"answered_at":' || json_quote(NEW.answered_at) || ',"answer_json":' || json_quote(NEW.answer_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS applications_update_noted;
CREATE TRIGGER applications_update_noted AFTER UPDATE ON applications WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'applications', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"listing_id":' || json_quote(OLD.listing_id) || ',"round":' || json_quote(OLD.round) || ',"status":' || json_quote(OLD.status) || ',"terms_json":' || json_quote(OLD.terms_json) || ',"move_in_on":' || json_quote(OLD.move_in_on) || ',"people":' || json_quote(OLD.people) || ',"pets":' || json_quote(OLD.pets) || ',"created_at":' || json_quote(OLD.created_at) || ',"finished_at":' || json_quote(OLD.finished_at) || ',"answered_at":' || json_quote(OLD.answered_at) || ',"answer_json":' || json_quote(OLD.answer_json) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"listing_id":' || json_quote(NEW.listing_id) || ',"round":' || json_quote(NEW.round) || ',"status":' || json_quote(NEW.status) || ',"terms_json":' || json_quote(NEW.terms_json) || ',"move_in_on":' || json_quote(NEW.move_in_on) || ',"people":' || json_quote(NEW.people) || ',"pets":' || json_quote(NEW.pets) || ',"created_at":' || json_quote(NEW.created_at) || ',"finished_at":' || json_quote(NEW.finished_at) || ',"answered_at":' || json_quote(NEW.answered_at) || ',"answer_json":' || json_quote(NEW.answer_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS applications_delete_noted;
CREATE TRIGGER applications_delete_noted AFTER DELETE ON applications WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'applications', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"listing_id":' || json_quote(OLD.listing_id) || ',"round":' || json_quote(OLD.round) || ',"status":' || json_quote(OLD.status) || ',"terms_json":' || json_quote(OLD.terms_json) || ',"move_in_on":' || json_quote(OLD.move_in_on) || ',"people":' || json_quote(OLD.people) || ',"pets":' || json_quote(OLD.pets) || ',"created_at":' || json_quote(OLD.created_at) || ',"finished_at":' || json_quote(OLD.finished_at) || ',"answered_at":' || json_quote(OLD.answered_at) || ',"answer_json":' || json_quote(OLD.answer_json) || '}', NULL FROM noting;
END;

DROP TRIGGER IF EXISTS applicants_insert_noted;
CREATE TRIGGER applicants_insert_noted AFTER INSERT ON applicants WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'applicants', NULL, '{"id":' || json_quote(NEW.id) || ',"application_id":' || json_quote(NEW.application_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"position":' || json_quote(NEW.position) || ',"name":' || json_quote(NEW.name) || ',"email":' || json_quote(NEW.email) || ',"phone":' || json_quote(NEW.phone) || ',"token_hash":' || json_quote(NEW.token_hash) || ',"about_json":' || json_quote(NEW.about_json) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"signed_at":' || json_quote(NEW.signed_at) || ',"typed_name":' || json_quote(NEW.typed_name) || ',"consent_version":' || json_quote(NEW.consent_version) || ',"ip":' || json_quote(NEW.ip) || ',"browser":' || json_quote(NEW.browser) || ',"checks_json":' || json_quote(NEW.checks_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS applicants_update_noted;
CREATE TRIGGER applicants_update_noted AFTER UPDATE ON applicants WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'applicants', '{"id":' || json_quote(OLD.id) || ',"application_id":' || json_quote(OLD.application_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"position":' || json_quote(OLD.position) || ',"name":' || json_quote(OLD.name) || ',"email":' || json_quote(OLD.email) || ',"phone":' || json_quote(OLD.phone) || ',"token_hash":' || json_quote(OLD.token_hash) || ',"about_json":' || json_quote(OLD.about_json) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"signed_at":' || json_quote(OLD.signed_at) || ',"typed_name":' || json_quote(OLD.typed_name) || ',"consent_version":' || json_quote(OLD.consent_version) || ',"ip":' || json_quote(OLD.ip) || ',"browser":' || json_quote(OLD.browser) || ',"checks_json":' || json_quote(OLD.checks_json) || '}', '{"id":' || json_quote(NEW.id) || ',"application_id":' || json_quote(NEW.application_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"position":' || json_quote(NEW.position) || ',"name":' || json_quote(NEW.name) || ',"email":' || json_quote(NEW.email) || ',"phone":' || json_quote(NEW.phone) || ',"token_hash":' || json_quote(NEW.token_hash) || ',"about_json":' || json_quote(NEW.about_json) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"signed_at":' || json_quote(NEW.signed_at) || ',"typed_name":' || json_quote(NEW.typed_name) || ',"consent_version":' || json_quote(NEW.consent_version) || ',"ip":' || json_quote(NEW.ip) || ',"browser":' || json_quote(NEW.browser) || ',"checks_json":' || json_quote(NEW.checks_json) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS applicants_delete_noted;
CREATE TRIGGER applicants_delete_noted AFTER DELETE ON applicants WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'applicants', '{"id":' || json_quote(OLD.id) || ',"application_id":' || json_quote(OLD.application_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"position":' || json_quote(OLD.position) || ',"name":' || json_quote(OLD.name) || ',"email":' || json_quote(OLD.email) || ',"phone":' || json_quote(OLD.phone) || ',"token_hash":' || json_quote(OLD.token_hash) || ',"about_json":' || json_quote(OLD.about_json) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"signed_at":' || json_quote(OLD.signed_at) || ',"typed_name":' || json_quote(OLD.typed_name) || ',"consent_version":' || json_quote(OLD.consent_version) || ',"ip":' || json_quote(OLD.ip) || ',"browser":' || json_quote(OLD.browser) || ',"checks_json":' || json_quote(OLD.checks_json) || '}', NULL FROM noting;
END;
