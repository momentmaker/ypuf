-- What an AI may do in a cluster without asking first. Only people can change it. No row means it always asks.
CREATE TABLE house_rules (
  cluster_id TEXT PRIMARY KEY REFERENCES clusters (id) ON DELETE CASCADE,
  -- Rent reminders are fine this many days after rent was due. Null asks every time.
  reminder_days INTEGER CHECK (reminder_days BETWEEN 1 AND 28),
  -- Repairs up to this much are fine with the vendors below. Null asks every time.
  repair_limit_cents INTEGER CHECK (repair_limit_cents > 0),
  -- For the AI to read. Nothing checks that it listens.
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE house_rule_vendors (
  cluster_id TEXT NOT NULL REFERENCES house_rules (cluster_id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors (id) ON DELETE CASCADE,
  PRIMARY KEY (cluster_id, vendor_id)
);
CREATE INDEX house_rule_vendors_vendor ON house_rule_vendors (vendor_id);

-- The rule that let an AI do this without asking, in words, as it was that day.
ALTER TABLE activity_log ADD COLUMN house_rule TEXT;
