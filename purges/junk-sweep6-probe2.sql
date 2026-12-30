\echo == w2 rooms by name-shape (sample 40) ==
select id, name, created_at::date from rooms where world_id='2' and (name like '%wsgate%' or id>1862) and id not in (2726,2727,2731,2732,2951,2952,2728,2729) order by id limit 40;
\echo == name frequency clusters ==
select regexp_replace(name, '[0-9]+', 'N', 'g') shape, count(*) from rooms where world_id='2' group by 1 order by 2 desc limit 30;
