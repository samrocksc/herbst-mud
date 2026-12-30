Feature: Player equipment equip flow (TASK-004, ADR-0005)
  As a player
  I want to equip and unequip items I own, slot-aware
  So that my character wears the right gear and nobody can touch my equipment

  Background:
    Given I am logged in as smack
    And I own an equipped item in a slot

  Scenario: Equip requires authentication
    When an unauthenticated request equips any item by ID
    Then the response is 401 and the item state is unchanged

  Scenario: Only the owner can equip
    When another character's item ID is equipped with my character_id
    Then the response is a structured 403/404 error and the item state is unchanged

  Scenario: Equip from inventory succeeds
    When I buy an item from a vendor
    And I equip it from my inventory panel
    Then the item shows as equipped
    And the previous occupant of that slot is automatically unequipped

  Scenario: Unequip returns to inventory
    When I unequip an equipped item
    Then it is no longer equipped and remains in my inventory
