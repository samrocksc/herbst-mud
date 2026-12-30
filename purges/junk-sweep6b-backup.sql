\copy (select row_to_json(z) from zones z where z.world_id='2' and z.id ~ '(gate_|dmg_|http_|policy_|free_zone_|practice_zone_|no_combat_zone_|wsgate)[0-9]{10,}$') to '/tmp/sweep6b-zones.json'
\copy (select row_to_json(u) from users u where u.email ~ 'example\.com') to '/tmp/sweep6b-users.json'
\copy (select row_to_json(n) from npc_templates n where n.name ~ '[0-9]{16,}') to '/tmp/sweep6b-npc_templates.json'
\copy (select row_to_json(s) from shop_templates s where s.name ~ '[0-9]{16,}') to '/tmp/sweep6b-shop_templates.json'
\copy (select row_to_json(e) from equipment_templates e where e.name ~ '[0-9]{16,}' or e.slug ~ 'vendor_test_[0-9]{16,}') to '/tmp/sweep6b-equipment_templates.json'
select 'zones_users_npcs_shop_tpls_eq_tpls' tags,
 (select count(*) from zones where world_id='2' and id ~ '(gate_|dmg_|http_|policy_|free_zone_|practice_zone_|no_combat_zone_|wsgate)[0-9]{10,}$'),
 (select count(*) from users where email ~ 'example\.com'),
 (select count(*) from npc_templates where name ~ '[0-9]{16,}'),
 (select count(*) from shop_templates where name ~ '[0-9]{16,}'),
 (select count(*) from equipment_templates where name ~ '[0-9]{16,}' or slug ~ 'vendor_test_[0-9]{16,}');
