-- AUDIT part 2
SELECT 'room_links_junk' AS k, count(*) FROM characters_rooms_room WHERE character_id BETWEEN 2162 AND 2198;
SELECT 'users_detail' AS k, id, email, is_admin FROM users WHERE email ILIKE '%buy%' OR email ILIKE 'gearmo%';
SELECT 'rooms_regex_check' AS k, id, name FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate)1796514' ORDER BY id LIMIT 3;
SELECT 'rooms_regex_full', count(*) FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate)1796514';
SELECT 'shop_items_on_tpl', count(*) FROM shop_items si JOIN shop_templates st ON si.shop_id=st.id WHERE st.name ILIKE '%buy%';
SELECT 'dmg_logs_junk', count(*) FROM damage_logs WHERE attacker_id BETWEEN 2162 AND 2198 OR target_id BETWEEN 2162 AND 2198;
SELECT 'w2_total_now', count(*) FROM rooms WHERE world_id='2';
