-- AUDIT part 3: full junk-room census
SELECT name_class, count(*) FROM (
  SELECT CASE
    WHEN name ~ 'buy17965' THEN 'buy'
    WHEN name ~ 'eq17965' THEN 'eq'
    WHEN name ~ 'gate_17965' THEN 'gate'
    WHEN name ~ 'dmg_17965' THEN 'dmg'
    WHEN name ~ 'http_17965' THEN 'http'
    WHEN name ~ 'wsgate17965' THEN 'wsgate'
    ELSE 'other' END AS name_class
  FROM rooms WHERE id > 1862) t GROUP BY name_class ORDER BY name_class;
SELECT id, name FROM rooms WHERE id > 1862 AND name !~ '(buy|eq|gate_|dmg_|http_|wsgate)17965' ORDER BY id;
SELECT 'fk_tables_chars' AS k, conrelid::regclass FROM pg_constraint WHERE confrelid='characters'::regclass;
SELECT 'fk_tables_rooms', conrelid::regclass FROM pg_constraint WHERE confrelid='rooms'::regclass;
