-- Where a person's automatic backup goes. The secret key is encrypted with a key this database does not hold.
-- Connecting another bucket makes a new row, because nothing has been sent there yet.
-- busy_until is set while a run is sending, so that two runs never work on the same backup at once.
CREATE TABLE backups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  bucket TEXT NOT NULL,
  folder TEXT NOT NULL,
  key_id TEXT NOT NULL,
  sealed_secret_key TEXT NOT NULL,
  next_run_at TEXT NOT NULL,
  busy_until TEXT,
  finished_at TEXT,
  problem TEXT,
  failures INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX backups_user ON backups (user_id);
CREATE INDEX backups_due ON backups (next_run_at);

-- Each file is sent once and keeps its place, even after it is renamed or deleted in ypuf.
-- A file the bucket refused has no path. It is forgotten when the run finishes, so the next one tries it again.
CREATE TABLE backed_up_files (
  backup_id TEXT NOT NULL REFERENCES backups (id) ON DELETE CASCADE,
  file_id TEXT NOT NULL,
  path TEXT,
  refusal TEXT,
  PRIMARY KEY (backup_id, file_id),
  UNIQUE (backup_id, path),
  CHECK ((path IS NULL) <> (refusal IS NULL))
);
