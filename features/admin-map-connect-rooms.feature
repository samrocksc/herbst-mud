Feature: Admin Map Builder — connect existing rooms (TASK-016)
  As an admin using the Map Builder
  I want to link an exit between two existing rooms
  So that dead-end chains can be re-spliced without editing rooms.exits SQL by hand

  Background:
    Given I am logged in as an admin
    And I am editing the map for a world

  Scenario: Connect two existing rooms with a reciprocal exit
    When I open the "Connect Rooms" tool from the map toolbar
    And I search for and select room "Mushroom Cave" as the source
    And I choose direction "east"
    And I search for and select room "Glowing Cavern" as the target
    And the reciprocal checkbox stays checked
    And I click "Connect"
    Then the source room's exits include "east" pointing at the target room
    And the target room's exits include "west" pointing back at the source room
    And the new edge renders immediately on the map with direction-true anchors

  Scenario: Direction dropdown offers the layout directions plus up/down
    When I open the "Connect Rooms" tool
    Then the direction dropdown lists north, northeast, east, southeast, south, southwest, west, northwest, up and down
    And choosing "up" or "down" shows a floor indicator for the selected target

  Scenario: Target picker is a searchable select filtered to the edited world
    When I open the "Connect Rooms" tool and start typing in the target search box
    Then matching room names from the edited world appear in the dropdown
    And rooms from other worlds are not offered

  Scenario: Occupied direction slot is rejected without overwriting
    Given the source room already has an "east" exit to another room
    When I connect in direction "east" to any target
    Then the server responds with 409 naming the current target of that slot
    And the modal stays open with the conflict message shown
    And neither room's exits are modified

  Scenario: Occupied reciprocal slot is rejected unless one-way
    Given the target room already has an exit in the opposite direction to another room
    When I connect with the reciprocal checkbox checked
    Then the server responds with 409 listing the blocked opposite direction
    When I connect again with the reciprocal checkbox unchecked (one-way)
    Then only the source room's exit is created and the target room's exits are untouched

  Scenario: Bad target or cross-world connect is rejected
    Given the target room id does not exist
    When I connect
    Then the server responds with 404 "room not found"
    Given the target room belongs to a different world
    When I connect
    Then the server responds with 400 "rooms belong to different worlds"

  Scenario: Connect attempts are audit-logged
    Given I have connected room 12 east to room 7
    Then the room history log viewer shows an entry
      """text
      admin <user> linked room 12 (Source Hall) dir east → room 7 (Target Vault)
      """
