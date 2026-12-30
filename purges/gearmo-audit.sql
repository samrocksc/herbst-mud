-- AUDIT before Gearmo junk purge (read-only)
SELECT 'equipment_on_junk_chars' AS k, count(*) FROM equipment WHERE owner_id BETWEEN 2162 AND 2198;
SELECT 'item_instances_col' AS k, column_name FROM information_schema.columns WHERE table_name='item_instances' LIMIT 5;
SELECT 'shop_item_cols', column_name FROM information_schema.columns WHERE table_name='shop_items';
SELECT 'shop_tpl_junk', count(*) FROM shop_templates WHERE name ILIKE '%buy%' OR name ILIKE '%gearmo%';
SELECT 'item_inst_junk', count(*) FROM item_instances WHERE owner_id BETWEEN 2162 AND 2198;
SELECT 'junk_rooms', count(*) FROM rooms WHERE name ~ '(buy|eq|gate_|dmg_|http_|wsgate)1796514';
SELECT 'junk_chars', count(*) FROM characters WHERE name ILIKE 'Gearmo buy%';
SELECT 'room_links', count(*) FROM characters_rooms_room WHERE character_id BETWEEN 2162 AND 2198;
SELECT 'user_junk', count(*) FROM users WHERE email ILIKE '%buy%' OR email ILIKE 'gearmo%';
SELECT 'char_factions_junk', count(*) FROM character_factions WHERE character_faction_memberships BETWEEN 2162 AND 2198;
