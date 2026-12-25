-- A paper that went out to be signed on a screen. Nothing in it changes once it's out.
CREATE TABLE signings (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  lease_id TEXT REFERENCES leases (id) ON DELETE SET NULL,
  -- One of SIGNABLE in src/shared/signing.ts.
  paper TEXT NOT NULL,
  title TEXT NOT NULL,
  -- Exactly what everyone reads, as a Paper in src/shared/papers/paper.ts.
  paper_json TEXT NOT NULL,
  -- For a renewal: the new term and rent, which ypuf puts into the records once everyone has signed.
  terms_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('out', 'done', 'declined', 'taken_back')),
  created_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  -- When the landlords heard that it's their turn, so that they hear it once.
  landlords_told_at TEXT,
  done_at TEXT,
  -- The signed PDF.
  file_id TEXT REFERENCES files (id) ON DELETE SET NULL,
  -- 1 until the landlord who sent it got the signed PDF by email.
  is_copy_due INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX signings_cluster ON signings (cluster_id, created_at);
CREATE INDEX signings_property ON signings (property_id);
CREATE INDEX signings_lease ON signings (lease_id);
CREATE INDEX signings_file ON signings (file_id);

CREATE TABLE signers (
  id TEXT PRIMARY KEY,
  signing_id TEXT NOT NULL REFERENCES signings (id) ON DELETE CASCADE,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  -- In the order of the paper. Landlords sign after the tenants.
  position INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Tenant', 'Landlord')),
  name TEXT NOT NULL,
  -- Null for a landlord who signs in ypuf.
  email TEXT,
  -- Their link, which only they get. Null when there is none, or when it's over.
  token_hash TEXT UNIQUE,
  signed_at TEXT,
  -- What they typed as their name, and how they drew it: a list of strokes, or null when they only typed.
  typed_name TEXT,
  strokes_json TEXT,
  -- Which words they agreed to: CONSENT_VERSION in src/shared/signing.ts.
  consent_version TEXT,
  -- Where the signature came from.
  ip TEXT,
  browser TEXT,
  declined_at TEXT,
  reason TEXT,
  -- 1 until they got the signed PDF by email.
  is_copy_due INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX signers_signing ON signers (signing_id, position);
CREATE INDEX signers_cluster ON signers (cluster_id);

-- A signed PDF that is still to come from a backup goes back to its paper.
ALTER TABLE files_to_come ADD COLUMN signing_id TEXT;

-- From scripts/undo-triggers.ts, so that what an AI does here can be taken back.
DROP TRIGGER IF EXISTS signings_insert_noted;
CREATE TRIGGER signings_insert_noted AFTER INSERT ON signings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signings', NULL, '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"paper":' || json_quote(NEW.paper) || ',"title":' || json_quote(NEW.title) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"terms_json":' || json_quote(NEW.terms_json) || ',"status":' || json_quote(NEW.status) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || ',"expires_at":' || json_quote(NEW.expires_at) || ',"landlords_told_at":' || json_quote(NEW.landlords_told_at) || ',"done_at":' || json_quote(NEW.done_at) || ',"file_id":' || json_quote(NEW.file_id) || ',"is_copy_due":' || json_quote(NEW.is_copy_due) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS signings_update_noted;
CREATE TRIGGER signings_update_noted AFTER UPDATE ON signings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"paper":' || json_quote(OLD.paper) || ',"title":' || json_quote(OLD.title) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"terms_json":' || json_quote(OLD.terms_json) || ',"status":' || json_quote(OLD.status) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || ',"expires_at":' || json_quote(OLD.expires_at) || ',"landlords_told_at":' || json_quote(OLD.landlords_told_at) || ',"done_at":' || json_quote(OLD.done_at) || ',"file_id":' || json_quote(OLD.file_id) || ',"is_copy_due":' || json_quote(OLD.is_copy_due) || '}', '{"id":' || json_quote(NEW.id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"property_id":' || json_quote(NEW.property_id) || ',"lease_id":' || json_quote(NEW.lease_id) || ',"paper":' || json_quote(NEW.paper) || ',"title":' || json_quote(NEW.title) || ',"paper_json":' || json_quote(NEW.paper_json) || ',"terms_json":' || json_quote(NEW.terms_json) || ',"status":' || json_quote(NEW.status) || ',"created_by":' || json_quote(NEW.created_by) || ',"created_at":' || json_quote(NEW.created_at) || ',"expires_at":' || json_quote(NEW.expires_at) || ',"landlords_told_at":' || json_quote(NEW.landlords_told_at) || ',"done_at":' || json_quote(NEW.done_at) || ',"file_id":' || json_quote(NEW.file_id) || ',"is_copy_due":' || json_quote(NEW.is_copy_due) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS signings_delete_noted;
CREATE TRIGGER signings_delete_noted AFTER DELETE ON signings WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signings', '{"id":' || json_quote(OLD.id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"property_id":' || json_quote(OLD.property_id) || ',"lease_id":' || json_quote(OLD.lease_id) || ',"paper":' || json_quote(OLD.paper) || ',"title":' || json_quote(OLD.title) || ',"paper_json":' || json_quote(OLD.paper_json) || ',"terms_json":' || json_quote(OLD.terms_json) || ',"status":' || json_quote(OLD.status) || ',"created_by":' || json_quote(OLD.created_by) || ',"created_at":' || json_quote(OLD.created_at) || ',"expires_at":' || json_quote(OLD.expires_at) || ',"landlords_told_at":' || json_quote(OLD.landlords_told_at) || ',"done_at":' || json_quote(OLD.done_at) || ',"file_id":' || json_quote(OLD.file_id) || ',"is_copy_due":' || json_quote(OLD.is_copy_due) || '}', NULL FROM noting;
END;
DROP TRIGGER IF EXISTS signers_insert_noted;
CREATE TRIGGER signers_insert_noted AFTER INSERT ON signers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signers', NULL, '{"id":' || json_quote(NEW.id) || ',"signing_id":' || json_quote(NEW.signing_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"position":' || json_quote(NEW.position) || ',"role":' || json_quote(NEW.role) || ',"name":' || json_quote(NEW.name) || ',"email":' || json_quote(NEW.email) || ',"token_hash":' || json_quote(NEW.token_hash) || ',"signed_at":' || json_quote(NEW.signed_at) || ',"typed_name":' || json_quote(NEW.typed_name) || ',"strokes_json":' || json_quote(NEW.strokes_json) || ',"consent_version":' || json_quote(NEW.consent_version) || ',"ip":' || json_quote(NEW.ip) || ',"browser":' || json_quote(NEW.browser) || ',"declined_at":' || json_quote(NEW.declined_at) || ',"reason":' || json_quote(NEW.reason) || ',"is_copy_due":' || json_quote(NEW.is_copy_due) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS signers_update_noted;
CREATE TRIGGER signers_update_noted AFTER UPDATE ON signers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signers', '{"id":' || json_quote(OLD.id) || ',"signing_id":' || json_quote(OLD.signing_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"position":' || json_quote(OLD.position) || ',"role":' || json_quote(OLD.role) || ',"name":' || json_quote(OLD.name) || ',"email":' || json_quote(OLD.email) || ',"token_hash":' || json_quote(OLD.token_hash) || ',"signed_at":' || json_quote(OLD.signed_at) || ',"typed_name":' || json_quote(OLD.typed_name) || ',"strokes_json":' || json_quote(OLD.strokes_json) || ',"consent_version":' || json_quote(OLD.consent_version) || ',"ip":' || json_quote(OLD.ip) || ',"browser":' || json_quote(OLD.browser) || ',"declined_at":' || json_quote(OLD.declined_at) || ',"reason":' || json_quote(OLD.reason) || ',"is_copy_due":' || json_quote(OLD.is_copy_due) || '}', '{"id":' || json_quote(NEW.id) || ',"signing_id":' || json_quote(NEW.signing_id) || ',"cluster_id":' || json_quote(NEW.cluster_id) || ',"position":' || json_quote(NEW.position) || ',"role":' || json_quote(NEW.role) || ',"name":' || json_quote(NEW.name) || ',"email":' || json_quote(NEW.email) || ',"token_hash":' || json_quote(NEW.token_hash) || ',"signed_at":' || json_quote(NEW.signed_at) || ',"typed_name":' || json_quote(NEW.typed_name) || ',"strokes_json":' || json_quote(NEW.strokes_json) || ',"consent_version":' || json_quote(NEW.consent_version) || ',"ip":' || json_quote(NEW.ip) || ',"browser":' || json_quote(NEW.browser) || ',"declined_at":' || json_quote(NEW.declined_at) || ',"reason":' || json_quote(NEW.reason) || ',"is_copy_due":' || json_quote(NEW.is_copy_due) || '}' FROM noting;
END;
DROP TRIGGER IF EXISTS signers_delete_noted;
CREATE TRIGGER signers_delete_noted AFTER DELETE ON signers WHEN EXISTS (SELECT 1 FROM noting)
BEGIN
  INSERT INTO row_changes (change_id, table_name, old_json, new_json)
  SELECT change_id, 'signers', '{"id":' || json_quote(OLD.id) || ',"signing_id":' || json_quote(OLD.signing_id) || ',"cluster_id":' || json_quote(OLD.cluster_id) || ',"position":' || json_quote(OLD.position) || ',"role":' || json_quote(OLD.role) || ',"name":' || json_quote(OLD.name) || ',"email":' || json_quote(OLD.email) || ',"token_hash":' || json_quote(OLD.token_hash) || ',"signed_at":' || json_quote(OLD.signed_at) || ',"typed_name":' || json_quote(OLD.typed_name) || ',"strokes_json":' || json_quote(OLD.strokes_json) || ',"consent_version":' || json_quote(OLD.consent_version) || ',"ip":' || json_quote(OLD.ip) || ',"browser":' || json_quote(OLD.browser) || ',"declined_at":' || json_quote(OLD.declined_at) || ',"reason":' || json_quote(OLD.reason) || ',"is_copy_due":' || json_quote(OLD.is_copy_due) || '}', NULL FROM noting;
END;
