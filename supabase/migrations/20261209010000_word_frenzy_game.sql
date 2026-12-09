-- Word Frenzy catalogue row (+ retail name alignment for Penalty Shootout).
insert into games (name, slug, status, note)
values ('Word Frenzy', 'wordfrenzy', 'active', 'Form words. Score high. Win!')
on conflict (slug) do nothing;

update games set name = 'Penalty Shootout' where slug = 'penalty' and name = 'Penalty Duel';

-- Legacy third-party catalogue rows are not NUZEK games and have no engine
-- module; deactivate them so they never surface as hostable titles.
update games set status = 'inactive'
where slug not in ('chess', 'match3', 'quiz', 'pool', 'penalty', 'wordfrenzy');
