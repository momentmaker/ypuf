-- A phone that loses the answer to an upload has to find out whether its receipt arrived. So a link that was used stays
-- for a while and says so, instead of looking like one that expired.
ALTER TABLE upload_links ADD COLUMN used_at TEXT;
