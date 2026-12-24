-- An AI like Instinct won't hold on to a key it was handed. The person saves its login in its vault instead.
DROP TABLE agent_codes;

-- Null until the AI signs in for the first time.
ALTER TABLE agent_keys ADD COLUMN first_used_at TEXT;
