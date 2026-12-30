-- ROUND 3: remaining scaffold chars (all >1900 except chefsmack 2159), their equipment, junk users, rooms
\o /tmp/junk-backup3-20261206.txt
SELECT 'JUNK_CHARS_R3', id, name FROM characters WHERE id>1900 AND id<>2159;
\o
DELETE FROM equipment WHERE owner_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM active_effects WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_abilities WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_skills WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_class_histories WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_race_histories WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_channels WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_competencies WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_ignores WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159) OR ignored_character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_tags WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM quest_progresses WHERE character_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM tell_queues WHERE sender_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159) OR recipient_id IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM character_factions WHERE character_faction_memberships IN (SELECT id FROM characters WHERE id>1900 AND id<>2159);
DELETE FROM npc_abilities WHERE npc_template_id IN (SELECT id FROM npc_templates WHERE deleted);
DELETE FROM characters WHERE id>1900 AND id<>2159;
DELETE FROM users WHERE email LIKE '%@example.com%' OR email ~ 'buy17965';
DELETE FROM rooms WHERE id>1862;
-- VERIFY
SELECT 'chars_gt1900', id, name FROM characters WHERE id>1900;
SELECT 'users_now', id, email FROM users;
SELECT 'rooms_now', count(*) FROM rooms;
SELECT 'rooms_gt1862', count(*) FROM rooms WHERE id>1862;
SELECT 'gearmo', id, name, current_room_id FROM characters WHERE name ILIKE '%gearmo%';
SELECT 'w2_rooms', count(*) FROM rooms WHERE world_id='2';
SELECT 'equip_now', count(*) FROM equipment;
