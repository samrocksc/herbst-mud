---
id: "2"
title: "SSH client screen-driven UI refactor"
status: accepted
date: 2026-11-11
author: Leonardo
tags: [adr, ssh, tui, ux]
---

# ADR 2: SSH client screen-driven UI refactor

## Context

Current SSH MUD client (`herbst/`) uses Bubble Tea TUI with hardcoded
elements. Desired: thin WebSocket client rendering server-driven "screens",
mirroring web-client philosophy. World data stays server-side; TUI only renders.

## Decision

Refactor SSH client into charm-based Bubble Tea screens driven by WebSocket
messages from game server. No hardcoded world data; server emits screen
payloads (rooms, combat, inventory, etc.). Client holds render state only.

## Consequences

- Removes hardcoded game content from `herbst/`.
- Aligns SSH client with `web-client/` rendering model.
- Requires server to emit structured screen payloads over `/ws`.
- More flexible: same screen definitions can feed web + SSH.

## Client schema (from interview 2026-11-11)
- Create TUI-friendly screen payload schema (not direct reuse of web JSON).
- Scrollback: aim clear; enable mouse-over-SSH scrollback where terminal supports it.
- Auth: username+password only; no SSH keys.

## Open references

- Reuse exact web screen JSON or define separate TUI-friendly schema?
- Chat/log scrollback behavior parity?
- Auth/session flow differences (SSH keys vs token)?
