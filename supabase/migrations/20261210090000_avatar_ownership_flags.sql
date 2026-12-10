-- Avatar ownership repair: equipped avatars become permanently owned, and
-- accounts that predate the cosmetic shop keep every avatar (they were free then).
update users set owned_avatars = case
  when coalesce(owned_avatars, '') = '' then avatar_key
  else owned_avatars || ',' || avatar_key
end
where coalesce(avatar_key, '') <> ''
  and (',' || coalesce(owned_avatars, '') || ',') not like '%,' || avatar_key || ',%';

update users set owned_avatars = 'fox,dragon,owl,lion,frog,panda,unicorn,wolf,slime,phoenix,raccoon,robot'
where username not like 'guest_%' and created_at < '2026-12-09';
