-- FINAL SWEEP: name-pattern junk across all ids; orphan equipment
SELECT 'junk_anywhere' AS k, id, world_id, name FROM rooms
 WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits|testuser|TestHero|Equipster|Gate Tester|Peaceful Room wsgate)17965'
 ORDER BY id;
DELETE FROM equipment WHERE owner_id IS NULL OR owner_id NOT IN (SELECT id FROM characters);
DELETE FROM active_effects WHERE character_id NOT IN (SELECT id FROM characters);
DELETE FROM character_factions WHERE character_faction_memberships NOT IN (SELECT id FROM characters) OR faction_character_factions NOT IN (SELECT id FROM characters);
-- chars referencing any remaining junk rooms?
SELECT 'chars_in_junkrooms', id, name, current_room_id, starting_room_id, respawn_room_id FROM characters
 WHERE current_room_id IN (SELECT id FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965')
    OR starting_room_id IN (SELECT id FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965')
    OR respawn_room_id IN (SELECT id FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965');
DELETE FROM room_zones WHERE room_id IN (SELECT id FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965');
DELETE FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965';
-- zones from test names?
SELECT 'junk_zones', id, name FROM zones WHERE id ~ 'wsgate|buy17965|eq17965|gate_17965|dmg_17965|http_17965';
DELETE FROM zones WHERE id ~ '(wsgate|buy|eq|gate_|dmg_|http_)17965';
-- FINAL VERIFY
SELECT 'rooms_left_junk', count(*) FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965';
SELECT 'w2_rooms', count(*) FROM rooms WHERE world_id='2';
SELECT 'equip_now', count(*) FROM equipment;
SELECT 'users_now', count(*) FROM users;
SELECT 'chars_now', count(*) FROM characters;
SELECT 'all_gearmo', id, name, is_npc, current_room_id FROM characters WHERE name ILIKE '%gearmo%';
SELECT 'zones_left', id, name FROM zones ORDER BY id;
SELECT 'rooms_w2_list', id, name FROM rooms WHERE world_id='2' AND id>1850 ORDER BY id;
