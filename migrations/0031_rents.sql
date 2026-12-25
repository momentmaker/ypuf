-- What similar homes nearby ask, from RentCast. Only the last answer for each rental is kept. It can be looked up again,
-- so it isn't in an export.
CREATE TABLE rent_lookups (
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT NOT NULL,
  -- Null for a home without units.
  unit_id TEXT REFERENCES units (id) ON DELETE CASCADE,
  looked_up_at TEXT NOT NULL,
  -- What RentCast was told about the rental, as RentQuestion in src/server/rentcast.ts.
  question_json TEXT NOT NULL,
  -- A list of SimilarHome in src/shared/rents.ts.
  homes_json TEXT NOT NULL,
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX rent_lookups_place ON rent_lookups (property_id, COALESCE(unit_id, ''));
CREATE INDEX rent_lookups_cluster ON rent_lookups (cluster_id);

-- One row for each question to RentCast, which charges for every one past the plan. It stays when a rental is deleted.
CREATE TABLE rent_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  asked_at TEXT NOT NULL
);
CREATE INDEX rent_requests_time ON rent_requests (asked_at);
