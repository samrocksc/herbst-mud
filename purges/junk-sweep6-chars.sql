\echo == characters table columns ==
select column_name from information_schema.columns where table_name='characters' order by ordinal_position;
\echo == chars referencing junk rooms (any column) ==
select id, name, current_room_id from characters where current_room_id in (select id from rooms where world_id='2' and name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+');
