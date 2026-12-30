SELECT 'equip_by_owner' AS k, CASE WHEN owner_id IS NULL THEN 'null' ELSE 'set' END, count(*) FROM equipment GROUP BY 2;
SELECT 'equip_junkroom', count(*) FROM equipment WHERE room_id IN (SELECT id FROM rooms WHERE id>1862);
SELECT 'equip_top_owners', owner_id, count(*) FROM equipment WHERE owner_id IS NOT NULL GROUP BY owner_id ORDER BY count(*) DESC LIMIT 10;
SELECT 'user_emails_sample', id, email, created_at::date FROM users ORDER BY id DESC LIMIT 12;
SELECT 'user_count_patterns', CASE WHEN email ~ '(buy17965|testhero|example.com)' THEN 'junk-pattern' ELSE 'check' END, count(*) FROM users GROUP BY 2;
SELECT 'rooms_gt1862_now', count(*) FROM rooms WHERE id>1862;
