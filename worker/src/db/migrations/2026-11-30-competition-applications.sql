-- Migration: competition applications, rubrics and judges.
--
-- Staff build an application form (questions) and a scoring rubric for a
-- competition, and assign judges by email. Members apply in the portal; a
-- judge whose signed-in, verified email matches an assignment scores the
-- submitted applications against the rubric.
--
-- Purely ADDITIVE: new columns (all defaulted) and new tables. Nothing existing
-- is rewritten or dropped.
--
-- Apply ONCE, after 2026-11-08-community-v4.sql and BEFORE deploying the
-- matching Worker build:
--
--   npx wrangler d1 execute ecenter-crm --remote --yes \
--     --file=./worker/src/db/migrations/2026-11-30-competition-applications.sql
--
-- The ALTER TABLE lines are not repeatable: "duplicate column name" means it
-- was already applied.

-- 1. Application settings on competitions. -----------------------------------

ALTER TABLE competitions ADD COLUMN application_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE competitions ADD COLUMN application_intro TEXT;
ALTER TABLE competitions ADD COLUMN application_questions TEXT NOT NULL DEFAULT '[]';  -- JSON, same shape as event registration questions
ALTER TABLE competitions ADD COLUMN applications_close_at TEXT;                        -- NULL = open while published
ALTER TABLE competitions ADD COLUMN rubric_json TEXT NOT NULL DEFAULT '[]';            -- JSON [{id, label, description, maxScore}]

-- 2. New tables. ----------------------------------------------------------------

-- One application per member per competition. Drafts are private to the
-- applicant; judges and staff see submitted ones.
CREATE TABLE IF NOT EXISTS competition_applications (
  id             TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  customer_id    TEXT NOT NULL REFERENCES customers(id),
  user_id        TEXT NOT NULL REFERENCES users(id),
  venture_name   TEXT NOT NULL,
  answers_json   TEXT NOT NULL DEFAULT '{}',
  status         TEXT NOT NULL DEFAULT 'draft',   -- draft | submitted | withdrawn
  submitted_at   TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  UNIQUE (competition_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_competition_applications_status ON competition_applications(competition_id, status);

-- Judges are assigned by email, so they can be added before they have an
-- account. Access follows the signed-in user's verified email.
CREATE TABLE IF NOT EXISTS competition_judges (
  id             TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  customer_id    TEXT NOT NULL REFERENCES customers(id),
  email          TEXT NOT NULL,                   -- trimmed + lowercased
  name           TEXT,
  invited_by     TEXT REFERENCES users(id),
  invite_sent_at TEXT,
  created_at     TEXT NOT NULL,
  UNIQUE (competition_id, email)
);
CREATE INDEX IF NOT EXISTS idx_competition_judges_email ON competition_judges(customer_id, email);

-- One score sheet per judge per application. Scores are JSON keyed by rubric
-- criterion id, so editing the rubric never orphans a row.
CREATE TABLE IF NOT EXISTS competition_scores (
  id             TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id),
  application_id TEXT NOT NULL REFERENCES competition_applications(id),
  judge_id       TEXT NOT NULL REFERENCES competition_judges(id),
  user_id        TEXT NOT NULL REFERENCES users(id),
  scores_json    TEXT NOT NULL DEFAULT '{}',
  comment        TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  UNIQUE (application_id, judge_id)
);
CREATE INDEX IF NOT EXISTS idx_competition_scores_competition ON competition_scores(competition_id);
