# T-023 — Import Game World with rename + fresh world ID

**Source:** Sam's proposal, 2026-12-30: alongside "Import Game World", allow giving the imported game a **new name and new world ID** so an import creates a *copy* rather than binding to the exported world's identity.

## Design (proposal — confirm against server reality when implementing)
- Import panel gains two optional fields: **New World Name**, **New World ID** (or "import as fresh copy" checkbox → server allocates next free ID).
- Behavior when provided: importer remaps every world reference in the uploaded JSON (rooms.world_id, zones.world_id, characters.current_world, factions, etc.) to the new ID and sets the world's name. No collision with the source world; source world unchanged.
- Without fields: current behavior (import in place) — unchanged.
- Guards: 400 when new ID collides with an existing world; reject import if the JSON's world refs are unmappable (fail closed, transactional).
- The export fix in T-022 is a prerequisite (import round-trip needs a valid export first).

## DoD
- Export world 2 → import with name "Import Test World" + fresh ID → new world plays: rooms/zones/characters present, map renders, world count +1.
- Re-import attempting same new ID → clean 400.
- Source world unchanged after import.
- openapi + API_REFERENCE sync; tsc clean; `go build ./...` green; binary rebuilt + live verify; NO scaffolds left (import-test world deleted after verification, canon intact).
- Raphael DoD gate. No commits — staged for Sam.
