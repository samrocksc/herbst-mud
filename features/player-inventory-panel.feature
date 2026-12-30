Feature: Player inventory panel layout (TASK-003)
  As a player
  I want the top-right inventory panel to be openable and fully readable
  So that I can review items I purchased without content being cut off

  Background:
    Given I am logged in as smack
    And I am in the game client at http://100.67.206.65:5174

  Scenario: Toggle is easy to open
    When I look at the top-right inventory toggle
    Then it is a visible labeled control with a hit area of at least 40px
    And clicking it opens the inventory panel
    And clicking it again closes the panel

  Scenario: Panel content is never cut off
    Given I own at least one item
    When the inventory panel is open
    Then all items are fully visible or reachable by scrolling inside the panel
    And the panel does not overflow the viewport horizontally or vertically

  Scenario: Panel scales with content
    When the inventory contains many items
    Then the panel grows to a sane maximum height and scrolls internally
    And the chat scrollback and vitals remain visible and unshifted

  Scenario: No layout regression
    When I open and close the inventory panel
    Then the room view, scrollback, and vitals layout is unchanged when the panel is closed
