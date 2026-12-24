-- How the owner's house looks on the home screen. Null draws one from the property's kind.
ALTER TABLE properties ADD COLUMN house_json TEXT;

-- Set when the owner says there is no receipt, so ypuf stops asking for it.
ALTER TABLE expenses ADD COLUMN no_receipt INTEGER NOT NULL DEFAULT 0 CHECK (no_receipt IN (0, 1));

-- Paying a bill records an expense. Deleting that expense opens the bill again.
CREATE TABLE bills (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_cents INTEGER CHECK (amount_cents > 0),
  due_on TEXT NOT NULL,
  expense_id TEXT REFERENCES expenses (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX bills_cluster ON bills (cluster_id, due_on);
CREATE INDEX bills_property ON bills (property_id);
CREATE INDEX bills_expense ON bills (expense_id);
