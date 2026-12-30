@admin @rooms @enclosures
Feature: Room enclosures (ADR-0008)

  Rooms can contain rooms: setting parent_room_id on a room places it inside
  the parent's enclosure (max 2 levels). The rooms list carries
  parent_room_id, GET /api/rooms/:id/interior exposes the children of an
  enclosure in the standard rooms shape, deleting an enclosure drops its
  interior rooms (FK ON DELETE CASCADE), and the connect tool refuses
  boundary crossings that skip the enclosure entry room.

  Background:
    Given the dev stack is running
    And I am logged in as the admin user "sma" in world 2 (Ooze Surfers)

  Scenario: Create a room inside an enclosure
    When the admin creates a room with "parent_room_id" set to an enclosure entry room
    Then the room appears in the rooms list with that parent_room_id
    And the room shares the enclosure's world
    And the audit log has a "room.enclosure" row with operation "set"

  Scenario: Create a room on the outside plane
    When the admin creates a room without "parent_room_id"
    Then the room appears in the rooms list with parent_room_id unset
    And no "room.enclosure" audit row is written

  Scenario: Move a room into and out of an enclosure
    Given a flat room on the outside plane
    When the admin updates the room with "parent_room_id" set to an enclosure entry room
    Then the room payload carries that parent_room_id
    And the audit log has a "room.enclosure" row with operation "set"
    When the admin re-sends the same "parent_room_id"
    Then the update succeeds and audits nothing new
    When the admin updates the room with "parent_room_id" 0
    Then the room payload has parent_room_id unset
    And the audit log has a "room.enclosure" row with operation "unset"

  Scenario: Refuse a room deeper than 2 enclosure levels
    Given the chain outside -> enclosure -> interior already at 2 levels
    When the admin creates a room with "parent_room_id" set to that deepest room
    Then the API answers 400 naming the 2-level rule
    And the room is not created

  Scenario: Refuse moving a room that owns interior rooms deeper
    Given a room at enclosure level 1 that owns an interior room
    When the admin updates it with "parent_room_id" set to another level-1 room
    Then the API answers 400 naming the 2-level rule
    And the room keeps its previous enclosure

  Scenario: Refuse an enclosure across worlds
    Given an enclosure entry room in world 2
    When the admin creates a room in world 1 with that entry as "parent_room_id"
    Then the API answers 400 naming the same-world rule

  Scenario: Refuse self and cycle placements
    When the admin updates a room with "parent_room_id" set to itself
    Then the API answers 400
    When the admin updates an enclosure entry room with "parent_room_id" set to one of its interior rooms
    Then the API answers 400 naming the cycle rule

  Scenario: Deleting an enclosure drops its interior rooms
    Given an enclosure entry room with interior rooms
    And a surviving outside room with an exit pointing into the enclosure
    When the admin deletes the enclosure entry room
    Then the interior rooms are gone from the rooms list
    And the pointing exit is stripped from the surviving room

  Scenario: Interior map listing
    Given an enclosure entry room with interior rooms
    When the admin requests GET /api/rooms/{entry_id}/interior
    Then only the enclosure's children are returned in the standard rooms shape
    And an enclosure without interior rooms lists an empty array
    And an unknown room answers 404

  Scenario: Connect refuses crossings that skip the entry room
    Given an interior room of an enclosure and a flat outside room
    When the admin connects the interior room to the outside room
    Then the connect responds 409 naming the enclosure entry room convention
    When the admin connects the outside room into the interior room
    Then the connect responds 409 naming the enclosure entry room convention
    When the admin connects interiors of two different enclosures
    Then the connect responds 409 naming the enclosure entry room convention

  Scenario: Connect allows the enclosure door flows
    Given an enclosure entry room, its interior rooms, and a flat outside room
    When the admin connects the entry room to the outside room
    Then the connect succeeds
    When the admin connects the entry room to its interior rooms
    Then the connect succeeds
    When the admin connects interior rooms to their entry room or to siblings
    Then the connect succeeds
