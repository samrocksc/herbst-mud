\echo == FULL junk room candidate list ==
select id, name from rooms where world_id='2' and (
  name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+'
) order by id;
\echo == count candidates ==
select count(*) from rooms where world_id='2' and name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+';
\echo == safety check: canon names matching the patterns (must be 0 rows) ==
select id, name from rooms where world_id='2' and (name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+')
  and (name in ('Denrique''s Pizzeria','The Kitchen') or name like 'Eastway%' or name like 'Sewer Tunnel%' or name like 'A northern road%' or name like '%junkyard%' or name like '%street%' or name like '%paved%');
\echo == blank-name room ==
select id, name, world_id from rooms where world_id='2' and (name = '' or name is null);
\echo == junk-zone rooms (zone ids) ==
select id, name, zone_ids from rooms where world_id='2' and zone_ids::text like '%wsgate%';
\echo == characters in junk rooms (delete candidates beyond the 3 named) ==
select c.id, c.name from characters c join rooms r on c.room_id = r.id where r.world_id='2' and r.name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+';
\echo == canon count check: distinct character names (dedupe view) ==
select count(*) from rooms where world_id='2' and name not in (select name from rooms where world_id='2' and name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+');
