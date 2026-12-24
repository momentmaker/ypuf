-- What people who live there ask about most. Like the rest of a sticker, anyone who scans it can read this.
ALTER TABLE stickers ADD COLUMN trash_day TEXT CHECK (
  trash_day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')
);
ALTER TABLE stickers ADD COLUMN trash_notes TEXT;
ALTER TABLE stickers ADD COLUMN wifi_name TEXT;
ALTER TABLE stickers ADD COLUMN wifi_password TEXT;
ALTER TABLE stickers ADD COLUMN parking TEXT;
-- Tenants trust this with their rent, so an AI can't change it without a person's yes.
ALTER TABLE stickers ADD COLUMN how_to_pay TEXT;
