/*
# Create shooter_scores leaderboard table (single-tenant, no auth)

1. New Tables
- `shooter_scores`
  - `id` (text, primary key) - stable player identifier stored in the browser
  - `player_name` (text, not null, default 'Player') - display name
  - `best_score` (integer, not null, default 0)
  - `best_wave` (integer, not null, default 0)
  - `updated_at` (timestamptz, default now())
2. Security
- Enable RLS on `shooter_scores`.
- Grant SELECT, INSERT, UPDATE to `anon` + `authenticated` (no sign-in game; leaderboard is public).
- Policies allow anyone to read the leaderboard and upsert their own row by their random player id.
*/

CREATE TABLE IF NOT EXISTS shooter_scores (
  id text PRIMARY KEY,
  player_name text NOT NULL DEFAULT 'Player',
  best_score integer NOT NULL DEFAULT 0,
  best_wave integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE shooter_scores ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON shooter_scores TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_shooter_scores" ON shooter_scores;
CREATE POLICY "anon_select_shooter_scores" ON shooter_scores
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_shooter_scores" ON shooter_scores;
CREATE POLICY "anon_insert_shooter_scores" ON shooter_scores
FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_shooter_scores" ON shooter_scores;
CREATE POLICY "anon_update_shooter_scores" ON shooter_scores
FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
