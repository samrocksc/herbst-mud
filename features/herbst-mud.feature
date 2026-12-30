Feature: Herbst MUD — onboarding standard contracts

  Background:
    Given I am authenticated as an admin

  Scenario: Admin list calls are scoped by current world
    Given the WorldStore currentWorld is 3
    When I request a list of worlds, factions, or categories
    Then the request includes "?world_id=3"
    And no client-provided world_id field overrides WorldStore

  Scenario: World scope is never a form field
    Given I create or edit an entity
    When I submit a form
    Then the payload does not contain a "world_id" field
    And the server rejects any request supplying world_id in the body

  Scenario: ResourceSearchModal shows 5 most recent rows
    Given the admin opens a CRUD page
    When the ResourceSearchModal loads
    Then it displays 5 rows
    And they are the 5 most recently updated entities

  Scenario: SSH client contains no hardcoded world data
    Given the SSH client starts
    When it renders any screen
    Then all content comes from the backend over /ws
    And no world-specific data is baked into the client

  Scenario: Client world_id is a hint only
    Given the WorldStore sends currentWorld 3
    When a malicious client sends world_id 7 in query or body
    Then the server enforces world scope on its own
    And the response reflects server-side resolution, not client value

  Scenario: Brute-force auth is throttled
    Given 5 failed login attempts from one address
    When a 6th login is attempted
    Then the server returns 429
    And no further attempt is allowed until cooldown

  Scenario: DoD gate
    Given make test, make test-server, and tsc pass for web-client and admin
    Then release is eligible for QA sign-off

  Scenario: DoD requires dev database
    Given a dev Postgres database is not running
    When running make test-server
    Then the task is blocked
    And the tester reports the missing prerequisite
