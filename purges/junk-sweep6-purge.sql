begin;
create temp table junk_rooms as select id from rooms where world_id='2' and name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+';
create temp table junk_chars as select id, current_room_id, starting_room_id, respawn_room_id from characters where
  current_room_id in (select id from junk_rooms) or starting_room_id in (select id from junk_rooms) or respawn_room_id in (select id from junk_rooms);
create temp table junk_zones as select id from zones where id like 'wsgate%';

\echo == expect 141 / 201 / 3 ==
select (select count(*) from junk_rooms) jrooms, (select count(*) from junk_chars) jchars, (select count(*) from junk_zones) jzones;

\echo == safety: no canon char gets deleted (must be 0) ==
select count(*) from junk_chars jc join characters c on c.id=jc.id where c.name not like '%buy%' and c.name not like '%eq%' and c.name not like '%wsgate%' and c.name not like '%http%' and c.name not like '%gate_%' and c.name not like '%dmg_%';

delete from damage_logs where attacker_id in (select id from junk_chars) or target_id in (select id from junk_chars);
delete from damage_logs where attacker_id in (select id from junk_rooms) or target_id in (select id from junk_rooms);
delete from active_effects where character_id in (select id from junk_chars);
delete from equipment where owner_id in (select id from junk_chars) or exists (select 1 from rooms r where r.id = equipment.room_equipment and r.id in (select id from junk_rooms));
delete from shop_items where shop_id in (select id from junk_rooms);
delete from characters where id in (select id from junk_chars);
delete from rooms where id in (select id from junk_rooms);
delete from zones where id in (select id from junk_zones);

\echo == post-purge canon verify ==
select (select count(*) from rooms where world_id='2') rooms_w2,
       (select count(*) from zones where id like 'wsgate%') junk_zones_left,
       (select count(*) from characters) chars_all,
       (select count(*) from characters where name like '%wsgate%' or name like '%buy%' or name like 'Equipster%' or name like 'Gate Tester%') junk_chars_left,
       (select count(*) from zones) zones_all;
commit;
