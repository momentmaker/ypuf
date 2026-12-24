-- Which home in the county's records a property is, when its address wasn't enough, and what its owner pays in tax.
CREATE TABLE tax_settings (
  property_id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  county TEXT CHECK (county IN ('travis', 'williamson')),
  county_account TEXT,
  -- Dollars for each $100 of value. Null means the usual rate, which is a guess.
  tax_rate REAL CHECK (tax_rate > 0),
  updated_at TEXT NOT NULL,
  CHECK ((county IS NULL) = (county_account IS NULL)),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX tax_settings_cluster ON tax_settings (cluster_id);

-- One year's protest of one property's value. The owner files it. ypuf only keeps track.
CREATE TABLE protests (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  tax_year INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('prepared', 'filed', 'hearing', 'decided', 'dropped')),
  notice_date TEXT,
  notice_value_cents INTEGER,
  opinion_value_cents INTEGER,
  filed_on TEXT,
  -- The local date and time on the county's letter, such as 2027-06-14T09:30.
  hearing_at TEXT,
  result_value_cents INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (property_id, tax_year),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX protests_cluster ON protests (cluster_id);

-- What the comparison with similar homes last said, so the home screen can tell without looking at the county's data.
-- It can be worked out again at any time.
CREATE TABLE tax_checks (
  property_id TEXT PRIMARY KEY REFERENCES properties (id) ON DELETE CASCADE,
  -- Null when the county's records have no such home.
  tax_year INTEGER,
  verdict TEXT,
  -- Whole dollars.
  yearly_saving INTEGER,
  -- Which county data it was made from.
  data_version TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
