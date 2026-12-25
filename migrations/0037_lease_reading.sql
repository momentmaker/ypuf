-- A lease is only read when a person asks for that one, so somebody can have some read without having said anything about
-- their receipts. They count together. is_on is null until the person says.
CREATE TABLE receipt_reading_new (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  is_on INTEGER CHECK (is_on IN (0, 1)),
  month TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
INSERT INTO receipt_reading_new (user_id, is_on, month, used) SELECT user_id, is_on, month, used FROM receipt_reading;
DROP TABLE receipt_reading;
ALTER TABLE receipt_reading_new RENAME TO receipt_reading;
