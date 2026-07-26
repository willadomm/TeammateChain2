-- Run this once in your Supabase project's SQL Editor
-- (Project -> SQL Editor -> New query -> paste -> Run).

create table if not exists daily_scores (
  id bigint generated always as identity primary key,
  puzzle_number int not null,
  display_name text not null check (char_length(display_name) between 1 and 24),
  hops int not null check (hops >= 0 and hops <= 50),
  misses int not null check (misses >= 0 and misses <= 6),
  created_at timestamptz not null default now()
);

create index if not exists daily_scores_puzzle_idx on daily_scores (puzzle_number);

alter table daily_scores enable row level security;

-- Anyone can read scores (it's a public leaderboard by nature).
create policy "public read" on daily_scores
  for select using (true);

-- Anyone can submit a score. There's no auth in this app, so this is a
-- best-effort public leaderboard, not a cheat-proof one -- fine for a fun
-- daily game, not appropriate if real stakes are involved.
create policy "public insert" on daily_scores
  for insert with check (true);
