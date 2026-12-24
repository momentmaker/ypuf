-- What a stranger read the page in, so that the emails they asked for come in the same language.
ALTER TABLE reminders ADD COLUMN language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'zh'));
