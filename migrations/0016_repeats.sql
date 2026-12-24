-- Bills that come back, that pay themselves, or that cover every property. A column can't lose its NOT NULL, so the
-- table is made again.
CREATE TABLE bills_again (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  -- Null when it is for all of them, such as umbrella insurance.
  property_id TEXT,
  title TEXT NOT NULL,
  vendor TEXT,
  category TEXT NOT NULL,
  amount_cents INTEGER CHECK (amount_cents > 0),
  due_on TEXT NOT NULL,
  -- How long until the next one. Null for a bill that comes once.
  every_months INTEGER CHECK (every_months IN (1, 3, 6, 12)),
  -- The day of the month it was first due, so that one from the 31st finds its way back after February.
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  -- The bank pays it on the due date, so ypuf records it then.
  pays_itself INTEGER NOT NULL DEFAULT 0 CHECK (pays_itself IN (0, 1)),
  -- Only for a loan: the yearly rate in thousandths of a percent, what is still owed, and what the lender sets aside for
  -- taxes and insurance out of each payment.
  loan_rate INTEGER CHECK (loan_rate BETWEEN 0 AND 30000),
  loan_balance_cents INTEGER CHECK (loan_balance_cents > 0),
  loan_escrow_cents INTEGER CHECK (loan_escrow_cents > 0),
  -- The bill it follows. Paying a bill, taking that back, and paying it again still leaves one next bill.
  previous_id TEXT UNIQUE,
  expense_id TEXT REFERENCES expenses (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
INSERT INTO bills_again
  (id, cluster_id, property_id, title, category, amount_cents, due_on, due_day, expense_id, created_at, updated_at)
SELECT id, cluster_id, property_id, title, category, amount_cents, due_on, CAST(substr(due_on, 9, 2) AS INTEGER),
       expense_id, created_at, updated_at
FROM bills;
DROP TABLE bills;
ALTER TABLE bills_again RENAME TO bills;
CREATE INDEX bills_cluster ON bills (cluster_id, due_on);
CREATE INDEX bills_property ON bills (property_id);
CREATE INDEX bills_expense ON bills (expense_id);
CREATE INDEX bills_autopay ON bills (due_on) WHERE pays_itself = 1 AND expense_id IS NULL;
