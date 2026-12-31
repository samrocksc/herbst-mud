Feature: Player chat over WebSocket (ADR-0012)
  Player communications publish through one event path shared by WS and HTTP:
  every accepted message persists in chat_messages before fan-out, the server
  frame is the single echo, ignores suppress delivery per recipient, and
  offline tells queue until login.

  Background:
    Given the chat delivery subscriber is registered on the event bus
    And Alice and Bob are connected in room 5
    And Carol is connected in room 6

  Scenario: Room say reaches only the room, sender exactly once
    When Alice types "say hi"
    Then the command response carries no output line
    And Alice receives one type:"chat" frame with text 'Alice says, "hi"' and room 5
    And Bob receives one type:"chat" frame with text 'Alice says, "hi"'
    And Carol receives nothing
    And one chat_messages row exists with channel "say", from Alice, and room 5

  Scenario: Room-scoped delivery follows a move
    When Alice moves to room 6
    And Bob types "say again"
    Then Bob receives one type:"chat" frame
    And Alice receives nothing

  Scenario: Tell reaches target and sender once
    When Alice types "tell BOB hello there"
    Then Bob receives text 'Alice tells you, "hello there"'
    And Alice receives text 'You tell Bob, "hello there"'
    And Carol receives nothing
    And one chat_messages row exists with recipient Bob

  Scenario: Tell by numeric character id
    When Alice types "tell 102 hey"
    Then Bob receives text 'Alice tells you, "hey"'
    And Alice receives one echo

  Scenario: Unknown tell target fails before persistence
    When Alice types "tell nobody hi"
    Then Alice receives a refusal containing "There is no one named"
    And no chat_messages row exists
    And no tell is queued

  Scenario: Tell to an offline character queues and flushes on login
    Given Bob has no live connection
    When Alice types "tell bob hi offline"
    Then Alice receives one echo ending with "(offline — queued)"
    And one offline tell is queued for Bob
    When Bob logs in
    Then Bob receives text 'Alice tells you, "hi offline"'
    And the tell queue is empty

  Scenario: Ignoring the sender suppresses delivery for the recipient only
    Given Bob ignores Alice
    When Alice types "tell bob psst"
    Then Bob receives nothing
    And Alice still receives exactly one echo
    And one chat_messages row exists

  Scenario: Whisper frames
    When Alice types "whisper bob shh"
    Then Bob receives text 'Alice whispers to you, "shh"'
    And Alice receives text 'You whisper to Bob, "shh"'

  Scenario: Emote renders third person in the room
    When Alice types "emote waves"
    Then Bob receives text "Alice waves"
    And Alice receives text "Alice waves"

  Scenario: Self tell echoes exactly once
    When Alice types "tell alice yo"
    Then Alice receives exactly one frame

  Scenario: Disconnect removes listeners
    Given Alice's connection closes
    When Bob types "say hi"
    Then Bob receives one type:"chat" frame
    And Alice receives nothing

  Scenario: Queued tells deliver once on connect
    Given an offline tell from Alice queued for Bob
    When Bob logs in
    Then Bob receives text 'Alice tells you, "hi later"'
    And the tell queue is empty

  Scenario: Usage errors classify as hard failures
    When Alice types "say" with no message
    Then Alice receives "Usage: say <message>"
    When Alice types "emote" with no action
    Then Alice receives "Usage: emote <message>"
    When Alice types "tell bob" with no message
    Then Alice receives "Usage: tell <name|id> <message>"
    When Alice types "whisper" with no target
    Then Alice receives "Usage: whisper <name|id> <message>"
    And no chat_messages row exists
    And no type:"chat" frame is sent
