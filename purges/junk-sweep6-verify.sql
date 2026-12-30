\echo == w2 canon verify ==
select count(*) from rooms where world_id='2';
select id,name from characters where id in (5,2159,125,119,120,126) order by id;
select count(*) from character_factions where character_id=2159;
select id,name from zones where world_id='2';
\echo == dangling refs check ==
select count(*) from characters where current_room_id not in (select id from rooms);
select count(*) from damage_logs where attacker_id not in (select id from characters) or target_id not in (select id from characters);
select count(*) from exits where room_id not in (select id from rooms);
\echo == worlds table (export bug probe) ==
select * from worlds;
