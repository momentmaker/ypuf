-- The separate rentals inside one property, such as the two sides of a duplex. A single home has none.
CREATE TABLE units (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  name TEXT NOT NULL,
  bedrooms REAL,
  bathrooms REAL,
  square_feet INTEGER,
  position INTEGER NOT NULL,
  UNIQUE (property_id, name),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX units_cluster ON units (cluster_id);

-- What people call it. `kind` stays the property type that Schedule E asks for, which lumps these together.
ALTER TABLE properties ADD COLUMN building TEXT CHECK (building IN (
  'house', 'townhouse', 'condo', 'manufactured', 'duplex', 'triplex', 'fourplex', 'apartments'
));
