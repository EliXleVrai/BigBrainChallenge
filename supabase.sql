-- À coller dans Supabase > SQL Editor > Run
create table game(id int primary key default 1, phase text default 'lobby', q_idx int default 1, started_at bigint default 0, event jsonb);
insert into game(id) values(1);
create table groups(id serial primary key, name text not null, score int default 0);
create table questions(idx int primary key, type text, text text, options jsonb, correct int);
create table answers(group_id int references groups on delete cascade, q_idx int, choice int, primary key(group_id,q_idx));

alter table game replica identity full;
alter publication supabase_realtime add table game, groups, answers;
do $$ declare t text; begin foreach t in array array['game','groups','questions','answers'] loop
 execute format('alter table %I enable row level security',t);
 execute format('create policy "open" on %I for all using(true) with check(true)',t);
end loop; end $$;

-- Types prédéfinis : 'qcm' (4 choix) et 'tf' (True/False). "correct" = index de la bonne réponse (0 = A)
insert into questions values
(1,'qcm','Which animal is known as the "King of the Jungle"?','["Tiger","Lion","Elephant","Gorilla"]',1),
(2,'tf','In English, "library" means "librairie" in French.','["True","False"]',1),
(3,'qcm','What do people traditionally do at midnight on New Year''s Eve?','["Eat turkey","Count down and cheer","Hide eggs","Light candles on a cake"]',1);
insert into groups(name) values ('Team Red'),('Team Gold');
