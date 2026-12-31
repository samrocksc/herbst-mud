---
id: ADR-0012
title: Event-driven player communications over WebSocket (slice 1: room + DMs, persisted)
date: 2026-12-31
status: accepted
deciders: Sam Clark, Leonardo
---

# ADR-0012 — Event-driven player communications

## Context
Player communication is half-built. A chat service and HTTP endpoints exist
(`/api/chat/say|yell|shout|tell|whisper|emote|channel`, channels, ignore, offline tell
queue) with tables `channel_config`, `character_channel`, `character_ignore`,
`tell_queue` — but the service only builds a `MessageResult` and nothing delivers it:
`SendSay/Yell/Shout/Channel` return an empty recipient list, `SendTell/Whisper` return
`[toID]` and stop, there is no message table, and the web client never calls any of
these endpoints. The WebSocket command handler has no chat verbs, so `say hi` returns
"unknown command". The server already has an in-process event bus (`server/events`:
`Subscribe(type, fn)` / `Publish(Event{Type, Payload, Timestamp})`) used for XP,
achievements, quest triggers and event logs, and a WS hub keyed by user id that already
fans out room/character notifications.

## Decision
1. **Characters register event listeners at login.** On WS connect the hub registers the
   character in a topic listener registry (`chat.room.<roomId>`, `chat.dm.<charId>`,
   later `chat.channel.<name>` from `character_channel`) and deregisters on disconnect in
   the same cleanup that removes the connection from `connections`.
2. **Send = publish.** WS `command` gains the chat verbs `say`, `yell`, `emote`
   (room-scoped publishes) and `tell`, `whisper` (DM publishes, `tell <name>/<id> <msg>`).
   Publishing goes through `events.Default()` with event types `chat.say`, `chat.yell`,
   `chat.shout`, `chat.emote`, `chat.tell`, `chat.whisper` and payload
   `{from_character_id, from_name, channel, message, room_id?, to_character_ids?}`.
3. **One delivery subscriber.** A `chat_delivery` subscriber resolves recipients from the
   event payload (room topic for room verbs, target character for DMs, channel
   subscriptions for `chat.channel`) and pushes a single `ServerMessage{Type:"chat"}`
   frame per recipient connection. Recipients follow the existing ignore/block rules
   (`character_ignore`).
4. **Persistence.** New table `chat_messages` (id, world_id, room_id nullable,
   from_character_id, from_name, channel, message, to_character_id nullable, created_at).
   Every accepted message is written before fan-out; tells to offline characters land in
   the existing `tell_queue` and are delivered on login.
5. **Client.** `useMUDSocket` handles `type:"chat"` and appends a line with channel
   prefix and colour; `InputBar` accepts chat verbs; the existing HTTP chat routes stay
   wired to the same publish path so both transport surfaces behave identically.
6. **Slice 2 (not started here):** named channels (`ooc`, `guild`, `trade`, `help`, …)
   delivered via `chat.channel.<name>` topics driven by `character_channel`.

## Contract
- WS server→client message: `{type:"chat", text, channel, from:"<name>", room_id?, timestamp, data:{kind, tone?}}`.
- Sender sees the echoed formatted line exactly once (no double render: local optimistic
  line is NOT added for chat verbs; the server echo is the single source).
- No message is delivered to a character who has the sender ignored (sender still sees
  their own line).

## Test obligations (Raph)
- Two WS clients in the same room: `say` from A reaches B and A once.
- `tell` from A to B reaches only B (and A's echo); B ignoring A suppresses delivery.
- Different rooms: room-scoped messages do not cross rooms.
- Message row persisted in `chat_messages`; offline tell queued and delivered on login.
- Disconnect removes the character's listeners (no delivery to a dead socket).

## Consequences
- One code path for chat (event bus) shared by WS and HTTP; channel slice reuses the
  same registry without new transport.
- `connections` stays keyed by user id; the listener registry is keyed by character id
  and holds the `*WSConn` reference — both cleaned up together.
