-- Phones and computers on which somebody wants to hear from ypuf.
CREATE TABLE phones (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  -- Where the company behind the browser takes messages for it, and what locks them so that only this browser can read
  -- them. All three come from the browser.
  endpoint TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  auth_secret TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX phones_user ON phones (user_id);

-- Shows those companies that a message is from this ypuf. There is one, made when the first person asks for it.
CREATE TABLE push_key (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_key TEXT NOT NULL,
  sealed_private_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
