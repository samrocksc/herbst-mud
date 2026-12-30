2026-12-30 JUNK SWEEP #6 — FULL BLANKET PURGE (committed)
Scope: world 2 + global. Trigger: Sam saw 200-room map + buy<ts> Gearmo NPCs.
Deleted (backups in purges/junk-sweep6*):
- 141 scaffold rooms (buy/eq/wsgate/dmg_/http_/gate_ name classes; verified 59 canon remain, 0 canon-name collision, room 1857 blank-name kept = Eastway)
- 201 junk characters (Buyer/Stranger/Gearmo-buy/Equipster/Gate Tester/Zone Visitor/Brawler/HTTP Ooze; respawn=5 canon)
- 18 junk zones in w2 (15 ts-zones + 3 Policy Roundtrip) → 4 canon remain
- 159 example.com users → users=2 (sma/admin)
- 39 vendor_test_buy<ts> npc_templates (the visible "Gearmo buy<ts>" NPC screen rows)
- 39 junk shop_templates (+ their shop_items)
- 226 dup equipment_templates (traveler_boots_eq/plain_robe_eq/rolling_pin_buy <ts>; 0 referencing instances)
Gotchas confirmed: quest_progresses/character_quest_progress naming, equipment.owner_id (no character_id), npc shop link = shop_items.shop_id→shop_templates.id, damage_logs(attacker_id/target_id).
Final state verified: rooms_w2=59, chars=14 (canon list intact; several have NULL world_id pre-existing), users=2, zones w2=4, all junk-pattern counts 0, healthz ok, 200×3.
Open next: Sam's export/import feature request (export "World not found: 2" bug + import-with-new-name/ID proposal) — new ticket for Donnie pending.
