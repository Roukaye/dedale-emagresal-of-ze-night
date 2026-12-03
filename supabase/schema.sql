-- 🗄️ DÉDALE 3D — schéma Supabase
-- À exécuter une fois dans Supabase → SQL Editor → New query → Run.

create extension if not exists pgcrypto;

-- Joueurs : un compte = un pseudo (insensible à la casse)
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  username text not null check (char_length(username) between 2 and 16),
  username_key text not null unique,
  created_at timestamptz not null default now()
);

-- Parties jouées
create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  score int not null default 0,
  time int not null default 0,
  doors int not null default 0,
  clicks int not null default 0,
  shots int not null default 0,
  kills int not null default 0,
  walls int not null default 0,
  combos int not null default 0,
  hp int not null default 0,
  win boolean not null default false,
  difficulty text not null default 'easy' check (difficulty in ('easy', 'medium', 'hard')),
  created_at timestamptz not null default now()
);
-- (si la table existait déjà sans niveau)
alter table public.scores add column if not exists difficulty text not null default 'easy';
create index if not exists scores_player_idx on public.scores (player_id, created_at desc);
create index if not exists scores_score_idx on public.scores (score desc);
create index if not exists scores_diff_idx on public.scores (difficulty, score desc);

-- Classement : la meilleure partie de chaque joueur POUR CHAQUE NIVEAU
-- (le classement global = somme des 3 meilleurs scores, calculé côté serveur)
drop view if exists public.leaderboard;
create view public.leaderboard with (security_invoker = true) as
select distinct on (s.player_id, s.difficulty)
  s.player_id, p.username, s.difficulty, s.score, s.time, s.doors, s.clicks, s.shots, s.kills, s.walls, s.combos, s.hp, s.win, s.created_at,
  (select count(*) from public.scores c where c.player_id = s.player_id and c.difficulty = s.difficulty)::int as games
from public.scores s
join public.players p on p.id = s.player_id
order by s.player_id, s.difficulty, s.score desc, s.time asc;

-- Sécurité : RLS activé sans politique publique → seul le serveur (clé service_role) lit/écrit.
alter table public.players enable row level security;
alter table public.scores enable row level security;
grant select, insert, update, delete on public.players, public.scores to service_role;
grant select on public.leaderboard to service_role;
