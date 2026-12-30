INSERT INTO character_factions (character_faction_memberships, faction_character_factions, reputation, status, joined_at) VALUES (2159, 83, 50, 'active', now());
SELECT 'shop_tpl' AS k, id, name, owner_id, world_id FROM shop_templates ORDER BY id;
SELECT 'membership_back', character_faction_memberships, faction_character_factions FROM character_factions;
