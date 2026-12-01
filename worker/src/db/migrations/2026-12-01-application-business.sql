-- Migration: competition applications are made on behalf of a business.
--
-- Applicants pick one of the businesses they own in the community portal; the
-- application records which one. venture_name keeps the business's name as it
-- was when last saved, so the application still reads correctly if the
-- business is later renamed or removed.
--
-- Purely ADDITIVE. Apply ONCE, after 2026-11-30-competition-applications.sql
-- and BEFORE deploying the matching Worker build:
--
--   npx wrangler d1 execute ecenter-crm --remote --yes \
--     --file=./worker/src/db/migrations/2026-12-01-application-business.sql
--
-- "duplicate column name" means it was already applied.

ALTER TABLE competition_applications ADD COLUMN business_id TEXT REFERENCES businesses(id);
