\copy (select row_to_json(z) from zones z where id like 'policy_zone_%') to '/tmp/sweep6d-policy-zones.json'
select 'policy_zones', count(*) from zones where id like 'policy_zone_%';
delete from zones where id like 'policy_zone_%';
select (select count(*) from zones where world_id='2') zones_w2, (select count(*) from zones) zones_all;
