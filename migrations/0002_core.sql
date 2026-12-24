-- Overrides the installation's default PROPERTY_LIMIT for one account. Raised by hand.
CREATE TABLE account_limits (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  property_limit INTEGER NOT NULL CHECK (property_limit >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE clusters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE memberships (
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'manager', 'admin')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (cluster_id, user_id)
);
CREATE INDEX memberships_user ON memberships (user_id);

-- No secret token: an invitation is accepted by signing in with the invited, verified email address.
CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'manager', 'admin')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX invitations_pending ON invitations (cluster_id, email) WHERE status = 'pending';
CREATE INDEX invitations_email ON invitations (email) WHERE status = 'pending';
CREATE INDEX invitations_inviter ON invitations (invited_by, created_at);

CREATE TABLE owners (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('person', 'llc', 'partnership', 'corporation', 'trust')),
  created_at TEXT NOT NULL,
  UNIQUE (id, cluster_id)
);
CREATE INDEX owners_cluster ON owners (cluster_id);

-- account_id is whose property limit it uses. It is null once that account is deleted.
CREATE TABLE properties (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  account_id TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  street TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  zip TEXT NOT NULL,
  county TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('single_family', 'multi_family', 'short_term', 'commercial', 'land', 'other')),
  nickname TEXT,
  bedrooms REAL,
  bathrooms REAL,
  square_feet INTEGER,
  year_built INTEGER,
  purchased_on TEXT,
  purchase_price_cents INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, cluster_id)
);
CREATE INDEX properties_cluster ON properties (cluster_id);
CREATE INDEX properties_account ON properties (account_id);

-- The two-column foreign keys make it impossible to link records from different clusters.
CREATE TABLE property_owners (
  property_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  cluster_id TEXT NOT NULL,
  share_basis_points INTEGER NOT NULL CHECK (share_basis_points BETWEEN 1 AND 10000),
  PRIMARY KEY (property_id, owner_id),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, cluster_id) REFERENCES owners (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX property_owners_owner ON property_owners (owner_id);

-- property_id is null for a shared cost that has not been assigned to a property.
CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  property_id TEXT,
  spent_on TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
  category TEXT NOT NULL,
  vendor TEXT,
  description TEXT,
  created_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, cluster_id),
  FOREIGN KEY (property_id, cluster_id) REFERENCES properties (id, cluster_id) ON DELETE CASCADE
);
CREATE INDEX expenses_cluster ON expenses (cluster_id, spent_on);
CREATE INDEX expenses_property ON expenses (property_id, spent_on);

CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  cluster_id TEXT NOT NULL REFERENCES clusters (id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL,
  operation TEXT NOT NULL,
  input_json TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'failed')),
  failure TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  decided_at TEXT
);
CREATE INDEX approvals_cluster ON approvals (cluster_id, status, created_at);

-- cluster_id is null for account-level events. before_json holds what an edit or deletion replaced.
CREATE TABLE activity_log (
  id TEXT PRIMARY KEY,
  cluster_id TEXT REFERENCES clusters (id) ON DELETE CASCADE,
  user_id TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  agent_name TEXT,
  operation TEXT NOT NULL,
  summary TEXT NOT NULL,
  target_id TEXT,
  before_json TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX activity_log_cluster ON activity_log (cluster_id, created_at);
CREATE INDEX activity_log_user ON activity_log (user_id, created_at);
