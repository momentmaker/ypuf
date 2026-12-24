-- Which language somebody reads ypuf in, so that it's the same on every device and in the emails they get.
CREATE TABLE account_languages (
  user_id TEXT PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (language IN ('en', 'zh'))
);
