-- A place that is for rent, as it reads on a rental site. What the property already says is not repeated here.
CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  unit_id TEXT REFERENCES units (id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'posted', 'closed')),
  headline TEXT,
  description TEXT,
  rent_cents INTEGER CHECK (rent_cents > 0),
  deposit_cents INTEGER CHECK (deposit_cents >= 0),
  available_on TEXT,
  lease_months INTEGER,
  pets TEXT,
  parking TEXT,
  laundry TEXT,
  utilities_included TEXT,
  other_facts TEXT,
  contact TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, cluster_id),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX listings_cluster ON listings (cluster_id);
CREATE INDEX listings_property ON listings (property_id);
CREATE INDEX listings_unit ON listings (unit_id);

CREATE TABLE listing_photos (
  listing_id TEXT NOT NULL,
  file_id TEXT NOT NULL REFERENCES files (id) ON DELETE CASCADE,
  cluster_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (listing_id, file_id),
  FOREIGN KEY (listing_id, cluster_id) REFERENCES listings (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX listing_photos_file ON listing_photos (file_id);
CREATE INDEX listing_photos_cluster ON listing_photos (cluster_id);

-- Where a listing is up. taken_down_on is null while it still is.
CREATE TABLE listing_posts (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  cluster_id TEXT NOT NULL,
  site TEXT NOT NULL,
  url TEXT,
  posted_on TEXT NOT NULL,
  taken_down_on TEXT,
  FOREIGN KEY (listing_id, cluster_id) REFERENCES listings (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX listing_posts_listing ON listing_posts (listing_id);
CREATE INDEX listing_posts_cluster ON listing_posts (cluster_id);

-- Where a cluster gets receipts by email. The token is the part of the address that nobody can guess. It isn't hashed,
-- because people need to look the address up, and all it opens is a pile of unfiled receipts.
-- account_id is whose storage the receipts use.
CREATE TABLE inboxes (
  cluster_id TEXT PRIMARY KEY REFERENCES clusters (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  last_email_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX inboxes_account ON inboxes (account_id);

-- Who an emailed receipt says it is from. Null when it was not emailed.
ALTER TABLE files ADD COLUMN emailed_by TEXT;
