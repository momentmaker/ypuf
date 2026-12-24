-- What appraisal districts publish about homes. Property facts only: never who owns them or where they get mail.
-- Values are whole dollars, as the districts keep them.
CREATE TABLE parcels (
  id INTEGER PRIMARY KEY,
  county TEXT NOT NULL CHECK (county IN ('travis', 'williamson')),
  account TEXT NOT NULL,
  tax_year INTEGER NOT NULL,
  address TEXT NOT NULL,
  -- House number and street name, written one way. See src/shared/street.ts.
  address_key TEXT NOT NULL,
  city TEXT,
  zip TEXT,
  -- What kind of building it is. See PARCEL_BUILDINGS in src/shared/taxes.ts.
  building TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  -- The district's grade for how well the building is made.
  class TEXT NOT NULL,
  living_area INTEGER NOT NULL,
  year_built INTEGER,
  land_value INTEGER NOT NULL,
  building_value INTEGER NOT NULL,
  market_value INTEGER NOT NULL,
  appraised_value INTEGER NOT NULL,
  last_year_value INTEGER,
  is_homestead INTEGER NOT NULL CHECK (is_homestead IN (0, 1)),
  UNIQUE (county, account)
);
CREATE INDEX parcels_address ON parcels (address_key);
CREATE INDEX parcels_similar ON parcels (county, neighborhood, building, class, living_area);

-- Which list of values each county's parcels came from.
CREATE TABLE rolls (
  county TEXT PRIMARY KEY CHECK (county IN ('travis', 'williamson')),
  tax_year INTEGER NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('preliminary', 'certified')),
  as_of TEXT NOT NULL,
  loaded_at TEXT NOT NULL
);
