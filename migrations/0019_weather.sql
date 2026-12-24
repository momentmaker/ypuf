-- What the National Weather Service expects, for ZIP codes that share their first three digits.
-- It's the same for everyone nearby, so it belongs to nobody.
CREATE TABLE weather (
  area TEXT PRIMARY KEY,
  -- Where the service keeps this area's forecast.
  forecast_path TEXT NOT NULL,
  sky TEXT NOT NULL CHECK (sky IN ('clear', 'clouds', 'rain', 'storm', 'snow', 'fog')),
  temperature INTEGER NOT NULL,
  -- The next hard freeze, as moments with the local time in them. Null when none is coming.
  freeze_from TEXT,
  freeze_until TEXT,
  freeze_low INTEGER,
  checked_at TEXT NOT NULL
);

ALTER TABLE house_rules ADD COLUMN warns_of_freeze INTEGER NOT NULL DEFAULT 0 CHECK (warns_of_freeze IN (0, 1));

-- The names and numbers a text goes to, as a list. Fixed here for the same reason as the email addresses.
ALTER TABLE messages ADD COLUMN phones_json TEXT NOT NULL DEFAULT '[]';
-- Sent as a text, by the owner or by their AI. ypuf has no phone.
ALTER TABLE messages ADD COLUMN is_text INTEGER NOT NULL DEFAULT 0 CHECK (is_text IN (0, 1));
-- When the freeze starts that it warns about.
ALTER TABLE messages ADD COLUMN about_freeze TEXT;
