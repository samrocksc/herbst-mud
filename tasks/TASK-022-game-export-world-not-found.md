# T-022 — Game World Export fails: "World not found: 2"

**Source:** Sam, 2026-12-30, admin Game Export/Import screen (world_id=2, Ooze Surfers).
**Symptom:** Export Game World → error banner `Export failed: World not found: 2`. Import panel untested against the same path.

## Reproduction
1. Admin :5173 → Game Export/Import.
2. World = "Ooze Surfers (2)" → click Export.
3. Error banner: "Export failed: World not found: 2".

## Facts from DB (2026-12-30)
- World 2 exists and is heavily used: rooms 59 (w2), characters.current_world='2', zones.world_id='2'.
- Hypothesis: export route resolves the world from a table/relationship that only knows the seeded default world (e.g. worlds/ent lookup missing where-world row, or exporting by `id` int vs string world ref). Locate the export handler (server/routes/game_export* or similar), find the lookup, fix it so any world row the DB actually scopes (rooms.world_id='2' etc.) exports.

## DoD
- Export of world 2 downloads a JSON containing rooms/zones/characters of world 2.
- Export of world 1 still works.
- Export of a non-existent id → clean 404 message, not a crash.
- `go build ./...` + go test green (pre-existing failures excluded), binary rebuilt + restarted + live-verified (healthz + real export round-trip).
- openapi sync if the route spec changes.
- NO scaffolding; canon world 2 data untouched.
- Raphael DoD gate after.
- No commits — staged for Sam.
