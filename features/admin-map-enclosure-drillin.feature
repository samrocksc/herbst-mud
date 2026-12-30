@admin @map-builder @enclosures
Feature: Enclosure drill-in UI on the Map Builder (ADR-0008, TASK-018)

  Room cards that own interior rooms carry a "N inside" badge and drill in
  to an interior canvas built from GET /api/rooms/:id/interior with the same
  orthogonal layout invariants as the outside plane. Enclosure cards wear
  Mikey's dark double-ring; the Chef's Guild enclosure alone wears the
  light-pink drill-in visual (pink is an enclosure visual, not a
  faction-gate visual). Adding a room inside pre-selects parent_room_id and
  the connect tool scopes to the enclosure.

  Background:
    Given the admin panel is running
    And I am logged in as the admin user "sma" in world 2 (Ooze Surfers)

  Scenario: Enclosure cards badge and drill in
    Given the enclosure room "Denrique's Pizzeria" (1418) has interior rooms
    When the map renders the floor view
    Then the room card shows a "N inside" badge
    And the card wears the dark double-ring
    When the admin clicks the badge
    Then the canvas shows only the enclosure's interior rooms
    And the layout invariants hold on the interior sub-graph

  Scenario: The Chef's Guild enclosure alone is pink
    Given the enclosure room "The Pizza Chef's Guild" (1421) sits inside Denrique's Pizzeria and owns interior rooms
    When the map renders its enclosure card
    Then the card carries the light-pink tint
    And clicking the card drills in to the guild's interior
    And every other enclosure card keeps the dark double-ring

  Scenario: Breadcrumb navigation without a reload
    Given an enclosure drill-in is open
    When the admin views the map header
    Then the breadcrumb reads "World ▸ Floor ▸ <Enclosure> ▸ interior"
    When the admin clicks "⬅ Back to floor"
    Then the floor view is shown without a page reload
    When the admin drills two levels deep
    Then the Back button reads "⬅ Back to <parent>"
    And clicking it returns to the parent enclosure's interior

  Scenario: Add Room inside pre-selects parent_room_id
    Given an interior view is open for an enclosure entry
    When the admin adds a room from the toolbar "+" menu
    Then the room is created with "parent_room_id" set to the enclosure entry
    And the room appears on the interior canvas
    And the entry card's badge count increases

  Scenario: Connect tool inside filters to the enclosure
    Given an interior view is open
    When the admin opens the Connect Rooms tool
    Then source and target lists are limited to the enclosure's interior rooms plus the entry room
    And the tool names the door-room convention in its hint

  Scenario: Delete an enclosure with confirmation of the cascade
    Given an enclosure entry room with interior rooms
    When the admin asks to delete the enclosure room
    Then the delete confirmation names the interior rooms that cascade
    When the admin confirms
    Then the interior rooms are gone
    And the map returns to the floor view

  Scenario: Zone color-coding on interior cards
    Given an interior room belongs to a colored zone
    When the interior canvas renders
    Then the room card carries the zone's color accent
