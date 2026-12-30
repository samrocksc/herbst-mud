\echo == remaining w2 zones ==
select id, name from zones where world_id='2';
\echo == any remaining named-junk anywhere ==
select 'rooms' t, count(*) from rooms where name ~ '(buy|eq|wsgate|dmg_|http_|gate_)[0-9]{10,}'
union all select 'chars', count(*) from characters where name ~ '[0-9]{16,}'
union all select 'users', count(*) from users where email ~ 'example\.com'
union all select 'npc_tpl', count(*) from npc_templates where name ~ '[0-9]{16,}'
union all select 'shop_tpl', count(*) from shop_templates where name ~ '[0-9]{16,}'
union all select 'eq_tpl', count(*) from equipment_templates where slug ~ '(plain_robe_eq|rolling_pin_buy|traveler_boots_eq)[0-9]{16,}';
\echo == canon characters ==
select id, name from characters order by id;
\echo == dangling refs ==
select 'char->room' , count(*) from characters where current_room_id is not null and current_room_id not in (select id from rooms)
union all select 'dmglog->char', count(*) from damage_logs where attacker_id is not null and attacker_id not in (select id from characters);
\echo == canon counts final ==
select (select count(*) from rooms where world_id='2') rooms_w2, (select count(*) from characters) chars, (select count(*) from users) users;
