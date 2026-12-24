-- The owner's own words for what they spend on. Each one has a usual line on Schedule E.
CREATE TABLE expense_names (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  name TEXT NOT NULL COLLATE NOCASE,
  category TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (cluster_id, name)
);

-- The category still decides the tax line, so one expense can differ from its name's usual line.
ALTER TABLE expenses ADD COLUMN name_id TEXT REFERENCES expense_names (id) ON DELETE SET NULL;
CREATE INDEX expenses_name ON expenses (name_id);

-- The parts of one payment share this, such as the interest and principal in a mortgage payment. Null for most.
-- Each part is an ordinary expense, so totals, filters, and exports need no second kind of record.
ALTER TABLE expenses ADD COLUMN payment_id TEXT;
CREATE INDEX expenses_payment ON expenses (payment_id) WHERE payment_id IS NOT NULL;

-- One receipt covers the whole payment. When its part goes, it moves to another one.
CREATE TRIGGER expense_part_deleted BEFORE DELETE ON expenses WHEN OLD.payment_id IS NOT NULL
BEGIN
  UPDATE files
  SET expense_id = (SELECT id FROM expenses WHERE payment_id = OLD.payment_id AND id <> OLD.id LIMIT 1)
  WHERE expense_id = OLD.id
    AND EXISTS (SELECT 1 FROM expenses WHERE payment_id = OLD.payment_id AND id <> OLD.id);
END;

-- Only for improvements. Null means the day it was paid for, and part of the building.
ALTER TABLE expenses ADD COLUMN in_service_on TEXT;
ALTER TABLE expenses ADD COLUMN depreciates_as TEXT
  CHECK (depreciates_as IN ('building', 'five_year', 'fifteen_year'));

-- The day it was first ready to rent. Null means the day it was bought.
ALTER TABLE properties ADD COLUMN in_service_on TEXT;
-- The land's part of the price. Land is never depreciated.
ALTER TABLE properties ADD COLUMN land_share_basis_points INTEGER
  CHECK (land_share_basis_points BETWEEN 0 AND 10000);

-- What Schedule E asks about each property on line 2.
CREATE TABLE property_tax_years (
  property_id TEXT NOT NULL,
  cluster_id TEXT NOT NULL,
  year INTEGER NOT NULL,
  days_rented INTEGER CHECK (days_rented BETWEEN 0 AND 366),
  days_personal INTEGER CHECK (days_personal BETWEEN 0 AND 366),
  PRIMARY KEY (property_id, year),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX property_tax_years_cluster ON property_tax_years (cluster_id);
