select table_name, column_name from information_schema.columns where table_name='shops' order by 2;
select column_name, foreign_table_name, foreign_column from information_schema.constraint_column_usage where table_name in ('shop_items','shops') limit 10;
