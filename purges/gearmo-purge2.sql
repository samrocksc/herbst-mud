-- find remaining characters referencing junk rooms
SELECT 'chars_in_junk' AS k, id, name, is_npc, current_room_id, starting_room_id, respawn_room_id FROM characters
 WHERE current_room_id IN (SELECT id FROM rooms WHERE id>1862)
    OR starting_room_id IN (SELECT id FROM rooms WHERE id>1862)
    OR respawn_room_id IN (SELECT id FROM rooms WHERE id>1862)
 ORDER BY id;
SELECT 'junk_rooms_by_class', CASE
    WHEN name ~ 'buy17965' THEN 'buy' WHEN name ~ 'eq17965' THEN 'eq' WHEN name ~ 'gate_17965' THEN 'gate'
    WHEN name ~ 'dmg_17965' THEN 'dmg' WHEN name ~ 'http_17965' THEN 'http' WHEN name ~ 'wsgate17965' THEN 'wsgate'
    WHEN name ~ 'encauth|encforb|exits' THEN 'enc' ELSE 'other' END cls, count(*)
 FROM rooms WHERE id>1862 GROUP BY 2 ORDER BY cls;
SELECT 'other_rooms_detail', id, name FROM rooms WHERE id>1862 AND name !~ '(buy|eq|gate_|dmg_|http_|wsgate|encauth|encforb|exits)17965' ORDER BY id LIMIT 20;
