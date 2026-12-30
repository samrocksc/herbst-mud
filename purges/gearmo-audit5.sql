SELECT 'owner_chars' AS k, e.owner_id, c.name, c.is_npc, count(*) AS items
FROM equipment e JOIN characters c ON c.id=e.owner_id
GROUP BY e.owner_id, c.name, c.is_npc
ORDER BY items DESC LIMIT 25;
SELECT 'owner_total', count(*) FROM equipment e LEFT JOIN characters c ON c.id=e.owner_id WHERE c.id IS NULL;
SELECT 'rooms_1856_1862', id, name, world_id FROM rooms WHERE id BETWEEN 1855 AND 1862;
