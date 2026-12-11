-- À exécuter une fois dans Supabase : Dashboard > SQL Editor > New query.
-- Le script peut être relancé sans risque.

-- 1. Une seule réponse par équipe et par question.
--    Nécessaire pour l'upsert de index.html (onConflict: "group_id,q_idx").
--    Si des doublons existent déjà, supprimez-les d'abord (ou videz la
--    table avec « New lobby » / « Reset scores »), sinon la création échoue.
create unique index if not exists answers_group_id_q_idx_key
  on public.answers (group_id, q_idx);

-- 2. Heure du serveur en millisecondes, utilisée par serverNow() dans
--    shared.js pour que tous les appareils partagent le même chrono.
--    Sans cette fonction, le jeu marche mais retombe sur l'horloge locale.
create or replace function public.server_now()
returns double precision
language sql
volatile
as $$
  select extract(epoch from clock_timestamp()) * 1000
$$;

grant execute on function public.server_now() to anon, authenticated;
