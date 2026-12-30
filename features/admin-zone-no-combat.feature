Feature: Zone combat policies (ADR-0007)
  Zones carry a combat_policy (free | no_combat | practice) and an optional
  required_faction gate. Hostile actions in a no_combat zone are refused
  with a zone-named message at every combat entry point; a room belonging
  to several zones resolves to its most restrictive policy; free rooms
  behave exactly as before.

  Background:
    Given the world is "2"
    And the guild zones are seeded idempotently by dbinit
      | zone               | combat_policy | room_ids |
      | Denriques Pizzeria | free          | 1418     |
      | The Kitchen        | no_combat     | 1419     |
      | The Freezer        | no_combat     | 1420     |

  Scenario: Chat attack in a peaceful zone is refused with a zone-named message
    Given a character standing in "The Kitchen" (room 1419)
    When the character sends the chat command "attack rat"
    Then the server replies "⚔ Combat is forbidden in The Kitchen — this is a peaceful zone."
    And no character in the room loses hitpoints

  Scenario: Damage endpoint refuses combat in a peaceful zone (chip and ability path)
    Given a hostile NPC standing in "The Freezer" (room 1420)
    And a character attacking it from the same room
    When the damage endpoint is called for the NPC
    Then the response status is 409
    And the error names "The Freezer"
    And the NPC keeps its full hitpoints

  Scenario: Most restrictive zone wins for multi-zone rooms
    Given a room belonging to both a "free" zone and a "no_combat" zone
    When combat is attempted in that room
    Then the refusal names the no_combat zone
    And the resolved policy is "no_combat"

  Scenario: Practice resolves as restrictive-but-allowed
    Given a room belonging to a "practice" zone
    When combat is attempted in that room
    Then combat is allowed and the resolved policy is "practice"

  Scenario: Combat in free rooms is unaffected (regression)
    Given a character standing in "Denriques Pizzeria" (room 1418)
    When the character attacks a hostile NPC in the room
    Then the damage is applied normally

  Scenario: Admin sets combat policy and required faction on a zone
    Given an administrator opens the zones panel in the map builder
    When the policy select for a zone is set to "No combat — peaceful zone"
    Then the zone is saved with combat_policy "no_combat"
    When the required faction is picked from the searchable options
    Then the zone is saved with required_faction set to that faction
    When the entry is changed back to "No faction requirement (open)"
    Then the zone's required_faction gate is cleared
