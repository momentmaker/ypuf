-- Each fall, ypuf puts the property tax bill on the list by itself. Until the real one comes, it says about how much.
ALTER TABLE bills ADD COLUMN estimate_cents INTEGER CHECK (estimate_cents > 0);
-- The lender pays the tax out of escrow, so there is no bill for the owner to pay.
ALTER TABLE tax_settings ADD COLUMN lender_pays INTEGER NOT NULL DEFAULT 0 CHECK (lender_pays IN (0, 1));
-- The last tax year that ypuf added a bill for, so that one the owner deletes stays deleted.
ALTER TABLE tax_settings ADD COLUMN billed_year INTEGER;
