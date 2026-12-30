\o /tmp/junk-backup4-20261206.txt
SELECT 'JUNK_SHOPS', id, name, npc_template_id FROM shop_templates WHERE name ~ 'buy17965';
\o
DELETE FROM shop_items WHERE shop_id IN (SELECT id FROM shop_templates WHERE name ~ 'buy17965');
DELETE FROM shop_templates WHERE name ~ 'buy17965';
SELECT 'final_shops', id, name FROM shop_templates;
SELECT 'final_shop_items', count(*) FROM shop_items;
SELECT 'final_sanity', (SELECT count(*) FROM rooms WHERE world_id='2') AS w2_rooms, (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM equipment) AS equip, (SELECT count(*) FROM characters) AS chars, (SELECT count(*) FROM zones) AS zones;
SELECT 'final_gearmo', id, name FROM characters WHERE name ILIKE '%gearmo%';
SELECT 'final_memberships', character_faction_memberships, faction_character_factions FROM character_factions;
