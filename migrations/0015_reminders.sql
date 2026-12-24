-- People without an account who want to hear from this ypuf once: when their county's new values are out, or when it opens.
CREATE TABLE reminders (
  -- Also the link in their emails, so it has to be impossible to guess.
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  wants_opening INTEGER NOT NULL CHECK (wants_opening IN (0, 1)),
  created_at TEXT NOT NULL,
  -- Null until they click the link in the first email. Until then they hear nothing else, and after a few days they're forgotten.
  confirmed_at TEXT,
  emailed_at TEXT
);
CREATE INDEX reminders_emailed ON reminders (emailed_at);

-- The homes they asked about, by the county's own number for each.
CREATE TABLE reminder_homes (
  reminder_id TEXT NOT NULL REFERENCES reminders (id) ON DELETE CASCADE,
  county TEXT NOT NULL,
  account TEXT NOT NULL,
  address TEXT NOT NULL,
  -- The values that were out when they asked. They hear about the first ones after these.
  tax_year INTEGER NOT NULL,
  PRIMARY KEY (reminder_id, county, account)
);
CREATE INDEX reminder_homes_due ON reminder_homes (county, tax_year);
