-- Who gets the Monday report by email, and when the next one goes out. Someone who isn't here doesn't get it.
CREATE TABLE report_emails (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  -- Such as "America/Chicago". It decides when the person's Monday morning is.
  time_zone TEXT NOT NULL,
  next_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX report_emails_next ON report_emails (next_at);
