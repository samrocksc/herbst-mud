-- #462 data repair: canon worlds had no room flagged is_root_room, so
-- CheckWorldReady rejected every character creation ("world is not ready").
-- Backup taken before the update: purges/rooms-pre-rootfix-20261231-101728.sql.gz
-- Sets the starting room of each canon world as its root entry point.
UPDATE rooms SET is_root_room = true WHERE world_id = '2' AND id = 1;   -- A Dank Ass Closet (is_starting_room=t)
UPDATE rooms SET is_root_room = true WHERE world_id = '15' AND id = 454; -- A Dank Ass Closet
UPDATE rooms SET is_root_room = true WHERE world_id = '16' AND id = 501; -- A Dank Ass Closet
UPDATE rooms SET is_root_room = true WHERE world_id = '1' AND id = 2;   -- Dank Ass Closet (only room in world 1)
