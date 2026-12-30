Feature: Player purchases shop items from a vendor (TASK-002 / ADR-0004)

  Background:
    Given I am authenticated as sma
    And I have a character in Ooze Surfers
    And an NPC "Gearmo Del Toro" with a shop is in the same room
    And I opened the shop with "shop Gearmo Del Toro"

  Scenario: Buy button calls the purchase endpoint with my character
    Given I selected the item "Rolling Pin" with quantity 1
    When I click the "Buy" button
    Then the client sends POST "/api/shops/2/buy?character_id=<my id>" with body item_id and quantity
    And the request carries the Authorization Bearer token

  Scenario: Successful purchase updates gold, stock, inventory, and log
    Given I have 100 gold and "Rolling Pin" costs 15 gold with stock 10
    When I buy 1 "Rolling Pin"
    Then the server responds with success, message, updated gold, updated stock, item, and instance ids
    And the shop gold display shows 85
    And the "Rolling Pin" stock shows 9
    And my equipment inventory contains one "Rolling Pin" instance that is not equipped
    And the transaction log contains "Bought Rolling Pin x1 for 15 gold."

  Scenario: Buying more than stock allows is rejected atomically
    Given "Rolling Pin" has stock 1
    When I try to buy 2
    Then the server responds 409 with "not enough stock"
    And stock stays at 1 and my gold is unchanged

  Scenario: Buying without enough gold rolls back the whole purchase
    Given I have 20 gold and "Rolling Pin" costs 15 gold with stock 10
    When I try to buy 2
    Then the server responds 402 with "not enough gold"
    And the shop stock is still 10
    And my gold is still 20
    And my inventory is still empty

  Scenario: Shopkeeper must be present in my room
    Given I am in a room without "Gearmo Del Toro"
    When I attempt to buy from the shop
    Then the server responds 409 with "the shopkeeper is not here"
    And no item is added to my inventory

  Scenario: Purchases are scoped to the shop's world
    Given my character is standing in world "1"
    And the shop belongs to world "2"
    When I attempt to buy from the shop
    Then the server responds 409 with "shop is not in your current world"

  Scenario: I cannot spend another player's character's gold
    Given another player's character "Stranger" is selected as the buyer
    When I attempt to buy from the shop
    Then the server responds 404 with "character does not belong to you"

  Scenario: Failed purchases are surfaced, not silent
    When a purchase fails with "not enough gold"
    Then the shop screen shows the error message
    And the transaction log contains the error message
    And no item is added to my inventory

  Scenario: Enter key and SEND share one submit path
    Given the command input has "shop Gearmo Del Toro" typed
    When I press Enter
    Then the command is submitted exactly once
    When I type "shop Gearmo Del Toro" and click "SEND"
    Then the command is submitted exactly once through the same handler
