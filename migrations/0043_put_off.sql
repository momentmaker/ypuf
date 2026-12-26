-- What somebody wants to look at another day, for them only. The key is the kind and the id of what the home screen
-- shows, such as "bill:…", from needKey in src/shared/home.ts.
CREATE TABLE put_off (
  user_id TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  need TEXT NOT NULL,
  -- The day that it comes back.
  until TEXT NOT NULL,
  PRIMARY KEY (user_id, need)
);
