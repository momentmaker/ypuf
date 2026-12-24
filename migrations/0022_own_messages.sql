-- ypuf follows the house rules itself now, by email and on its own, whether or not an AI is connected.
ALTER TABLE house_rules ADD COLUMN tells_of_visits INTEGER NOT NULL DEFAULT 0 CHECK (tells_of_visits IN (0, 1));
-- Whoever wrote the rules last. Their name is on what goes out.
ALTER TABLE house_rules ADD COLUMN set_by TEXT REFERENCES "user" (id) ON DELETE SET NULL;
