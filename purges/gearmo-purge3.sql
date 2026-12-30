-- PURGE ROUND 2: scaffold test chars + their deps + remaining junk rooms
\o /tmp/junk-backup2-20261206.txt
SELECT 'JUNK_CHARS_R2', id, name FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%');
\o
DELETE FROM equipment WHERE owner_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%')) OR room_id IN (SELECT id FROM rooms WHERE id>1862);
DELETE FROM active_effects WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_abilities WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_skills WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_class_histories WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_race_histories WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_channels WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_competencies WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_ignores WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_tags WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM quest_progresses WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM tell_queues WHERE sender_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%')) OR recipient_id IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM character_factions WHERE character_faction_memberships IN (SELECT id FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%'));
DELETE FROM users WHERE email ~ 'buy17965';
DELETE FROM characters WHERE id>1900 AND (name ~ '(buy|eq|wsgate|gate|dmg|http)17965' OR name ILIKE 'Equipster%' OR name ILIKE 'Stranger Equip%' OR name ILIKE 'Gate Tester%');
DELETE FROM room_zones WHERE room_id IN (SELECT id FROM rooms WHERE id>1862);
-- any remaining char blocking rooms?
SELECT 'still_blocked', id, name, current_room_id, starting_room_id, respawn_room_id FROM characters WHERE current_room_id IN (SELECT id FROM rooms WHERE id>1862) OR starting_room_id IN (SELECT id FROM rooms WHERE id>1862) OR respawn_room_id IN (SELECT id FROM rooms WHERE id>1862);
DELETE FROM rooms WHERE id>1862;
SELECT 'remaining_gt1862', count(*) FROM rooms WHERE id>1862;
SELECT 'gearmo_original', id, name, current_room_id FROM characters WHERE id=125;
SELECT 'all_gearmo', id, name FROM characters WHERE name ILIKE '%gearmo%';
SELECT 'w2_rooms_now', count(*) FROM rooms WHERE world_id='2';
SELECT 'chars_gt1900_left', id, name FROM characters WHERE id>1900;
SELECT 'users_now', count(*) FROM users;
SELECT 'equip_now', count(*) FROM equipment;
