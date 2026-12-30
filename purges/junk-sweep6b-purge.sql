begin;
create temp table junk_zones2 as select id from zones where world_id='2' and id ~ '(gate_|dmg_|http_|policy_|free_zone_|practice_zone_|no_combat_zone_|wsgate)[0-9]{10,}$';
create temp table junk_users2 as select id from users where email ~ 'example\.com';
create temp table junk_npc_templates as select id from npc_templates where name ~ '[0-9]{16,}' or slug ~ 'vendor_test_[0-9]{16,}';
create temp table junk_shop_templates as select id from shop_templates where name ~ '[0-9]{16,}';
create temp table junk_eq_templates as select id from equipment_templates where slug ~ '(plain_robe_eq|rolling_pin_buy|traveler_boots_eq)[0-9]{16,}';

\echo == expect 15 / 159 / 39 / 39 / 226 ==
select (select count(*) from junk_zones2) jz, (select count(*) from junk_users2) ju, (select count(*) from junk_npc_templates) jn, (select count(*) from junk_shop_templates) js, (select count(*) from junk_eq_templates) je;

\echo == safety: canon users sma/admin must not match (must be 0) ==
select count(*) from junk_users2 ju join users u on u.id=ju.id where u.email not like '%example.com%';

delete from shop_items where shop_id in (select id from junk_shop_templates);
delete from shop_templates where id in (select id from junk_shop_templates);
delete from equipment where equipment_template_id in (select id from junk_eq_templates);
delete from equipment_templates where id in (select id from junk_eq_templates);
delete from npc_templates where id in (select id from junk_npc_templates);
\echo == users-side char links then users ==
delete from characters where user_characters in (select id from junk_users2);
delete from users where id in (select id from junk_users2);
delete from zones where id in (select id from junk_zones2);

\echo == post-purge verify ==
select (select count(*) from zones where world_id='2') zones_w2,
       (select count(*) from zones) zones_all,
       (select count(*) from users) users_total,
       (select count(*) from users where email ~ 'example\.com') junk_users_left,
       (select count(*) from npc_templates where name ~ '[0-9]{16,}') junk_npc_left,
       (select count(*) from shop_templates where name ~ '[0-9]{16,}') junk_shop_left,
       (select count(*) from equipment_templates where slug ~ '(plain_robe_eq|rolling_pin_buy|traveler_boots_eq)[0-9]{16,}') junk_eq_left;
commit;
