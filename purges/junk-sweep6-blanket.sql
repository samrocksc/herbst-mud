\echo == junk zone candidates in w2 (ts-suffixed) ==
select id, name, world_id from zones where world_id='2' and id ~ '(gate_|dmg_|http_|policy_|free_zone_|practice_zone_|no_combat_zone_|wsgate)[0-9]{10,}$';
\echo == junk zones in ALL worlds (ts-suffixed) ==
select id, name, world_id from zones where id ~ '_([0-9]{16,}|[0-9]{10,})' and world_id != '2' limit 20;
\echo == junk users ==
select id, email, username from users where email ~ '(example\.com|buy|equip|test)' and email not in ('sma@herbstmud.local') limit 30;
select count(*) from users where email ~ 'example\.com';
\echo == junk npc_templates (ts-suffixed slug/name) ==
select count(*) from npc_templates where name ~ '[0-9]{16,}' or slug ~ '[0-9]{16,}';
select id, name from npc_templates where name ~ '[0-9]{16,}' limit 20;
\echo == shop_templates ts-suffixed ==
select count(*) from shop_templates where name ~ '[0-9]{16,}';
\echo == equipment_templates ts/slugs ==
select count(*) from equipment_templates where name ~ '[0-9]{16,}' or slug ~ '[0-9]{16,}';
\echo == shops in junk rooms aftermath ==
select id, name from shops;
\echo == characters blanket: ts-suffixed or test-ish names outside canon ids ==
select id, name, world_id, is_npc from characters where (name ~ '[0-9]{16,}' or lower(name) ~ 'testhero|gate tester|zone visitor|brawler|http ' or name ~ '^(Buyer|Stranger|Equipster|Gearmo buy)') order by id limit 30;
\echo == rooms blanket recheck ALL worlds for ts-pattern names ==
select world_id, count(*) from rooms where name ~ '(buy|eq|wsgate|dmg_|http_|gate_)[0-9]{10,}' group by world_id;
\echo == abilities/quests/items ts-suffixed ==
select 'abilities' t, count(*) from abilities where name ~ '[0-9]{16,}'
union all select 'quests', count(*) from quests where name ~ '[0-9]{16,}';
