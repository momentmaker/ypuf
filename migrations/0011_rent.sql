-- A lease on a whole place, or on one unit of it. A renewal is a lease of its own.
CREATE TABLE leases (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT NOT NULL,
  unit_id TEXT REFERENCES units (id) ON DELETE SET NULL,
  -- [{"name", "email", "phone"}]
  tenants_json TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  -- Null when it goes from month to month.
  ends_on TEXT,
  rent_cents INTEGER NOT NULL CHECK (rent_cents > 0),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 28),
  -- The first rent ypuf expects. Whatever came before is settled.
  count_from TEXT NOT NULL,
  grace_days INTEGER NOT NULL CHECK (grace_days BETWEEN 0 AND 28),
  deposit_cents INTEGER NOT NULL DEFAULT 0 CHECK (deposit_cents >= 0),
  renews_id TEXT REFERENCES leases (id) ON DELETE SET NULL,
  rekeyed_on TEXT,
  moved_out_on TEXT,
  forwarding_address TEXT,
  deposit_settled_on TEXT,
  -- What the owner kept, as [{"what", "cents"}].
  deductions_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, cluster_id),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX leases_cluster ON leases (cluster_id);
CREATE INDEX leases_property ON leases (property_id);
CREATE UNIQUE INDEX leases_renews ON leases (renews_id);

-- Money that moved, and charges besides the rent. The rent itself follows from the lease, so it is never stored.
CREATE TABLE rent_entries (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  lease_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'late_fee', 'charge', 'credit')),
  happened_on TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  note TEXT,
  created_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (lease_id, cluster_id) REFERENCES leases (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX rent_entries_cluster ON rent_entries (cluster_id, happened_on);
CREATE INDEX rent_entries_lease ON rent_entries (lease_id, happened_on);

-- Lines from the owner's bank statements. One that is in the books points to its record, and is open again without it.
CREATE TABLE bank_lines (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  posted_on TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
  -- Tells apart two equal lines on one day, so that importing a statement twice adds nothing.
  occurrence INTEGER NOT NULL,
  rent_entry_id TEXT REFERENCES rent_entries (id) ON DELETE SET NULL,
  expense_id TEXT REFERENCES expenses (id) ON DELETE SET NULL,
  is_ignored INTEGER NOT NULL DEFAULT 0 CHECK (is_ignored IN (0, 1)),
  created_at TEXT NOT NULL,
  UNIQUE (cluster_id, posted_on, amount_cents, description, occurrence)
);
CREATE INDEX bank_lines_rent_entry ON bank_lines (rent_entry_id);
CREATE INDEX bank_lines_expense ON bank_lines (expense_id);

-- Messages to tenants. Nothing leaves ypuf until sent_at is set, and only a person's yes sets it.
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  lease_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  -- The email addresses it goes to, as a list. Fixed here so that nobody says yes to one address and it goes to another.
  to_json TEXT NOT NULL,
  agent_name TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  -- 'self' when the owner sent it their own way.
  sent_by TEXT CHECK (sent_by IN ('email', 'self')),
  FOREIGN KEY (lease_id, cluster_id) REFERENCES leases (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX messages_cluster ON messages (cluster_id);
CREATE INDEX messages_lease ON messages (lease_id, created_at);

-- What each room looked like when the tenant moved in and out. Photos are files with the same room and moment.
CREATE TABLE condition_notes (
  lease_id TEXT NOT NULL,
  cluster_id TEXT NOT NULL,
  moment TEXT NOT NULL CHECK (moment IN ('in', 'out')),
  room TEXT NOT NULL,
  note TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (lease_id, moment, room),
  FOREIGN KEY (lease_id, cluster_id) REFERENCES leases (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX condition_notes_cluster ON condition_notes (cluster_id);

ALTER TABLE files ADD COLUMN lease_id TEXT REFERENCES leases (id) ON DELETE SET NULL;
ALTER TABLE files ADD COLUMN moment TEXT CHECK (moment IN ('in', 'out'));
ALTER TABLE files ADD COLUMN room TEXT;
CREATE INDEX files_lease ON files (lease_id);

ALTER TABLE upload_links ADD COLUMN lease_id TEXT REFERENCES leases (id) ON DELETE CASCADE;
ALTER TABLE upload_links ADD COLUMN moment TEXT;
ALTER TABLE upload_links ADD COLUMN room TEXT;
