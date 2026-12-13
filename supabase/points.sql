-- Système de points par joueur (issue #3).
-- À exécuter une fois dans Supabase : Dashboard > SQL Editor > New query,
-- APRÈS supabase/fixes.sql. Le script peut être relancé sans risque.
--
-- Avant : une seule réponse par équipe et par question.
-- Maintenant : chaque joueur répond. Une bonne réponse rapporte
--   +3 pts si elle est donnée dans les 5 premières secondes,
--   +2 pts entre 5 et 15 secondes,
--   +1 pt  entre 15 et 30 secondes.
-- Le score d'une équipe est la somme des points de ses joueurs.

-- 1. Nouvelles colonnes -------------------------------------------------

-- Joueur qui a répondu (même type que players.id).
do $$
declare
  pid_type text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'answers' and column_name = 'player_id'
  ) then
    select format_type(a.atttypid, a.atttypmod) into pid_type
    from pg_attribute a
    where a.attrelid = 'public.players'::regclass
      and a.attname = 'id';

    execute format(
      'alter table public.answers add column player_id %s references public.players(id) on delete cascade',
      pid_type
    );
  end if;
end $$;

-- Heure de la réponse (ms, heure du serveur) et points attribués
-- (null = pas encore comptabilisé).
alter table public.answers add column if not exists answered_at double precision;
alter table public.answers add column if not exists points integer;

-- Heure réelle de lancement de la question (started_at est décalé par
-- « Reveal now », ce qui fausserait le calcul du temps de réponse).
alter table public.game add column if not exists launched_at double precision;

-- Score personnel de chaque joueur.
alter table public.players add column if not exists score integer not null default 0;

-- 2. Une réponse par joueur et par question -----------------------------

-- Les anciennes réponses « par équipe » n'ont pas de joueur : on les supprime.
delete from public.answers where player_id is null;

-- L'ancien index empêchait deux joueurs d'une même équipe de répondre.
drop index if exists public.answers_group_id_q_idx_key;

create unique index if not exists answers_player_id_q_idx_key
  on public.answers (player_id, q_idx);

-- 3. Horodatage fiable --------------------------------------------------
-- L'heure de réponse est toujours fixée par le serveur (impossible de
-- tricher en envoyant une fausse heure depuis le téléphone).

create or replace function public.answers_set_answered_at()
returns trigger
language plpgsql
as $$
begin
  -- On ne change l'heure que si le choix change (pas lors de
  -- l'attribution des points par l'admin).
  if tg_op = 'INSERT' or new.choice is distinct from old.choice then
    new.answered_at := extract(epoch from clock_timestamp()) * 1000;
  end if;
  return new;
end;
$$;

drop trigger if exists answers_set_answered_at on public.answers;

create trigger answers_set_answered_at
  before insert or update on public.answers
  for each row execute function public.answers_set_answered_at();

-- 4. Droits de l'admin --------------------------------------------------
-- L'admin (utilisateur connecté) doit pouvoir écrire les points dans
-- answers et players. Sans effet si la RLS n'est pas activée.

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'answers' and policyname = 'admin can update answers'
  ) then
    create policy "admin can update answers" on public.answers
      for update to authenticated using (true) with check (true);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'players' and policyname = 'admin can update players'
  ) then
    create policy "admin can update players" on public.players
      for update to authenticated using (true) with check (true);
  end if;
end $$;
