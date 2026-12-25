-- What automatic reading made of a receipt, as JSON (ReceiptRead in src/shared/receipt-reading.ts). Kept with the file so
-- that each receipt is only sent out once. It only fills in a form, and the expense is what a person saves from there.
ALTER TABLE files ADD COLUMN read_json TEXT;

-- Whether a person lets ypuf send their receipts to be read, and how many were read in the month. No row means that they
-- haven't said.
CREATE TABLE receipt_reading (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  is_on INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  month TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
