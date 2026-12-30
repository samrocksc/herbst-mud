\echo == junk rooms (wsgate) ==
select id, name, parent_room_id from rooms where world_id='2' and name like '%wsgate%' order by id;
\echo == junk zones ==
select id, name from zones where id like 'wsgate%';
\echo == junk characters ==
select id, name, world_id, is_npc from characters where name like '%wsgate%';
\echo == canon snapshot (verify these stay) ==
select count(*) as rooms_w2 from rooms where world_id='2';
select count(*) as zones_all from zones;
select count(*) as chars_all from characters;
select id, name from characters where id in (2159,5,125,119,120) order by id;
\echo == exit references into junk rooms ==
select count(*) from rooms where world_id='2' and exits::text ~ '27(26|27)';
