\echo == gate-tester chars: room refs ==
select id, name, current_room_id, starting_room_id, respawn_room_id from characters where id in (2207,2345,2211);
\echo == other chars referencing junk rooms via start/respawn ==
select id, name, current_room_id, starting_room_id, respawn_room_id from characters where
  starting_room_id  in (select id from rooms where world_id='2' and name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+')
  or respawn_room_id in (select id from rooms where world_id='2' and name ~ 'buy[0-9]+|eq[0-9]+|wsgate[0-9]+|dmg_[0-9]+|http_[0-9]+|gate_[0-9]+');
