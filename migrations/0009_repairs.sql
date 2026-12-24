-- People the owner calls when something breaks.
CREATE TABLE vendors (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trade TEXT,
  phone TEXT,
  email TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX vendors_cluster ON vendors (cluster_id);

-- A sticker inside a rental. Whoever scans it can see how to stop the water and can report a repair, without signing in.
-- The token is all it takes, so it can be replaced. It is kept readable because the owner may print the sticker again.
CREATE TABLE stickers (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT NOT NULL,
  -- Null for a home without units. Goes with its unit, so it never turns into the whole place's sticker.
  unit_id TEXT REFERENCES units (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  is_on INTEGER NOT NULL DEFAULT 1 CHECK (is_on IN (0, 1)),
  water_shutoff TEXT,
  breaker TEXT,
  gas_shutoff TEXT,
  emergency_phone TEXT,
  emergency_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX stickers_cluster ON stickers (cluster_id);
CREATE UNIQUE INDEX stickers_place ON stickers (property_id, COALESCE(unit_id, ''));

-- Done when done_on is set, scheduled when only scheduled_on is, new otherwise.
-- What it cost is the amount of its expense, so the two can never disagree.
CREATE TABLE repairs (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT NOT NULL,
  unit_id TEXT REFERENCES units (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  details TEXT,
  job TEXT,
  urgency TEXT NOT NULL CHECK (urgency IN ('urgent', 'normal', 'low')),
  vendor_id TEXT REFERENCES vendors (id) ON DELETE SET NULL,
  scheduled_on TEXT,
  arrival TEXT,
  quote_cents INTEGER CHECK (quote_cents > 0),
  done_on TEXT,
  expense_id TEXT REFERENCES expenses (id) ON DELETE SET NULL,
  reported_by TEXT,
  reported_contact TEXT,
  sticker_id TEXT REFERENCES stickers (id) ON DELETE SET NULL,
  -- A report from a sticker that the owner hasn't answered yet.
  is_unseen INTEGER NOT NULL DEFAULT 0 CHECK (is_unseen IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX repairs_cluster ON repairs (cluster_id, done_on);
CREATE INDEX repairs_property ON repairs (property_id);
CREATE INDEX repairs_vendor ON repairs (vendor_id);
CREATE INDEX repairs_expense ON repairs (expense_id);
CREATE INDEX repairs_sticker ON repairs (sticker_id, created_at);
CREATE INDEX repairs_job ON repairs (job) WHERE done_on IS NOT NULL;

-- Deleting what a repair cost opens it again, the way deleting a payment opens a bill.
CREATE TRIGGER repairs_reopened BEFORE DELETE ON expenses
BEGIN
  UPDATE repairs SET done_on = NULL, expense_id = NULL WHERE expense_id = OLD.id;
END;

-- A photo of a repair is a file at the property. It is deleted along with the repair.
ALTER TABLE files ADD COLUMN repair_id TEXT REFERENCES repairs (id) ON DELETE CASCADE;
CREATE INDEX files_repair ON files (repair_id);
ALTER TABLE upload_links ADD COLUMN repair_id TEXT REFERENCES repairs (id) ON DELETE CASCADE;

-- Accounts that let others compare with what their finished repairs cost. Nothing else is stored for the price book:
-- it is worked out from the repairs of these accounts each time, so stopping takes effect at once.
CREATE TABLE price_sharers (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
