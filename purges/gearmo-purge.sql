-- GEARMO PURGE 2026-12-06 (backup first)
\o /tmp/junk-backup-20261206.txt
SELECT 'JUNK_CHARS', id, name, current_room_id FROM characters WHERE id>1900 AND name ~ 'buy17965';
SELECT 'JUNK_ROOMS', id, name FROM rooms WHERE id>1862 AND name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965';
SELECT 'JUNK_USERS', id, email FROM users WHERE email ~ 'buy17965';
SELECT 'JUNK_SHOP_TPL', id, name, owner_id FROM shop_templates WHERE owner_id BETWEEN 2162 AND 2198;
SELECT 'JUNK_EQUIP', id, name, owner_id, room_id FROM equipment WHERE owner_id BETWEEN 2162 AND 2198 OR room_id IN (SELECT id FROM rooms WHERE id>1862 AND name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965');
\o
-- PURGE (FK order)
DELETE FROM equipment WHERE owner_id BETWEEN 2162 AND 2198 OR room_id IN (SELECT id FROM rooms WHERE id>1862 AND name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965');
DELETE FROM active_effects WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_abilities WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_skills WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_class_histories WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_race_histories WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_channels WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_competencies WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM character_ignores WHERE character_id BETWEEN 2162 AND 2198 OR ignored_character_id BETWEEN 2162 AND 2198;
DELETE FROM character_tags WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM quest_progresses WHERE character_id BETWEEN 2162 AND 2198;
DELETE FROM tell_queues WHERE sender_id BETWEEN 2162 AND 2198 OR recipient_id BETWEEN 2162 AND 2198;
DELETE FROM character_factions WHERE character_faction_memberships BETWEEN 2162 AND 2198;
DELETE FROM shop_items WHERE shop_id IN (SELECT id FROM shop_templates WHERE owner_id BETWEEN 2162 AND 2198);
DELETE FROM shop_templates WHERE owner_id BETWEEN 2162 AND 2198;
DELETE FROM npc_abilities WHERE npc_template_id IN (SELECT id FROM npc_templates WHERE owner_character_id BETWEEN 2162 AND 2198);
DELETE FROM npc_templates WHERE owner_character_id BETWEEN 2162 AND 2198;
DELETE FROM characters WHERE id>1900 AND name ~ 'buy17965';
DELETE FROM users WHERE email ~ 'buy17965';
DELETE FROM room_zones WHERE room_id IN (SELECT id FROM rooms WHERE id>1862 AND name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965');
DELETE FROM rooms WHERE id>1862 AND name ~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965';
-- VERIFY
SELECT 'remaining_junk_chars', count(*) FROM characters WHERE id>1900 AND name ~ 'buy17965';
SELECT 'remaining_junk_rooms', count(*) FROM rooms WHERE id>1862;
SELECT 'gearmo_original', id, name, is_npc, current_room_id FROM characters WHERE id=125;
SELECT 'w2_rooms_now', count(*) FROM rooms WHERE world_id='2';
SELECT 'all_gearmo', id, name FROM characters WHERE name ILIKE '%gearmo%';
