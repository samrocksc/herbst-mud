-- zone cleanup
SELECT 'junk_zones_final' AS k, id, name FROM zones WHERE id ~ '17965';
DELETE FROM room_zones WHERE zone_id ~ '17965';
DELETE FROM zones WHERE id ~ '17965';
-- final state
SELECT 'final_zones', id, name, required_faction, combat_policy FROM zones ORDER BY id;
SELECT 'final_chars', id, name, is_npc, class, current_room_id FROM characters ORDER BY id;
SELECT 'final_smack_state', id, name, class, current_room_id FROM characters WHERE id IN (5,2159);
SELECT 'final_counts', (SELECT count(*) FROM rooms WHERE world_id='2') AS w2_rooms, (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM equipment) AS equipment, (SELECT count(*) FROM characters) AS chars, (SELECT count(*) FROM zones) AS zones, (SELECT count(*) FROM shop_templates) AS shop_templates, (SELECT count(*) FROM shop_items) AS shop_items;
SELECT 'final_gearmo', id, name, is_npc, current_room_id FROM characters WHERE name ILIKE '%gearmo%';
SELECT 'final_factions_w2', id, name, world_id FROM factions WHERE world_id='2';
SELECT 'chefsmack_faction', character_faction_memberships, faction_character_factions FROM character_factions;
