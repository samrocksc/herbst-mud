# TASK-014 — Class-gated zone access + MAP COLOR CODING

**Status:** DISPATCHED 2026-12-05 overnight (after TASK-017)
**Sam's clarified decisions 2026-12-05 (binding):**
- Refusal = structured WS event `{kind:'refusal', text:'You are not allowed in this area', tone:'negative', room:<id>}`. Server emits it at the movement gate; web client renders `tone:'negative'` as red and performs NO state change (bounce stays in current room). Document this event in `docs/API_REFERENCE.md` under a new "WebSocket Messages" section — it is the contract the SSH client will adapt to. Do NOT use inline markup.
- Map color coding stays per Mikey spec (faction-tint lock border + 🔒 badge + legend), EXCEPT enclosures: pink is used ONLY on the guild enclosure (Sam: "pink only on the guild") — see TASK-018.
- Gate location: server `tryMove` (movement gate with god-mode bypass), wired per ADR-0007 §4. Test target: world-2 Chef's Guild area of Denrique's Pizzeria: zone with `required_faction = pizza_chef` over the guild room(s) (Sam's building: room 1421 "The Pizza Chef's Guild").
- Pilot: character `chefsmack` (pizza_chef faction Sam built, id 80 class faction / 39 world faction — verify actual faction id in DB before wiring) CAN enter; a non-chef test character is bounced with the red refusal. chefsmack is KEPT after testing; the non-chef gate-test character is deleted after evidence capture.

**Original scope below (ADR-0007 §4):**

## Scope
1. Movement path enforcement: entering a zone with `required_faction` set — character must be a member of that faction (or, when the gate targets the `class` category, any class-faction the zone allows; v1: exact faction id).
   - Refusal: move is rejected with message naming the gate ("🍕 The Pizza Chef's Guild admits members of the Pizza Chef class only.").
   - Applies to all movement surfaces: ws tryMove (web/SSH TUI use it) — gate inside tryMove, not the route layer.
2. Membership source: existing `character_factions` (FACTION-001 schema) — verify a membership row exists with status active/any; NO new columns needed.
3. Admin zone editor: `required_faction` is a searchable faction select (existing useResourceSearch pattern; must pass `?world_id=`).
4. Seed: gate 1419 (The Kitchen) → pizza_chef (80) or the guild room 1421 — Sam's call on which door is gated; default: gate 1421 (The Pizza Chef's Guild) and 1422.
   - NOTE: non-gated non-members must still be able to *see* and *enter* Denrique's Pizzeria (1418) and order food — only inner guild doors are gated.
5. Escape hatch: world admins (existing god_mode flag) bypass gates for testing.

6. **Map viewer color coding (Sam, 2026-12-04, admin-only):** any room in/adjacent to a zone with `required_faction` set renders color-coded on the admin map — room card carries a lock accent in the zone's faction color/tint + a "gated" badge; legend in the map toolbar. Data source is the zone payload the map already receives (no new endpoint needed if rooms payload includes zone links; add `required_faction` to the rooms/zones payload the map uses).

## Verify (Leonardo) / DoD (Raph)
- smack (trash_mage) walks toward a gated room → refused with guild message; stays on previous room.
- Give smack pizza_chef membership → walk succeeds; exit back out allowed.
- god-mode bypass confirmed; ungated pizzeria entry unaffected; regen/other movement unaffected; Go tests for gate check incl. multi-exit rooms + build green.
