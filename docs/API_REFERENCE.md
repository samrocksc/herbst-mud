# API Reference

> 🔵 Last Updated: 2026-12-06 (T-017) — room enclosures: `parent_room_id`, GET /rooms/{id}/interior, connect boundary refusal; T-021 exits/connect + zones reconciled in openapi.json.

Complete REST API documentation for the Herbst MUD server.

**Base URL:**
- Development: `http://localhost:8080`
- Production: `https://your-api-domain.ondigitalocean.app`

**OpenAPI Spec:** Available at `/openapi.json`

---

## Table of Contents

- [Authentication](#authentication)
- [Health & Info](#health--info)
- [Users](#users)
- [Characters](#characters)
- [Rooms](#rooms)
- [Equipment](#equipment)
- [Shops](#shops)
- [Skills & Talents](#skills--talents)
- [Quests](#quests)
- [Dialog Nodes](#dialog-nodes)
- [Logs](#logs)
- [Backups](#backups)
- [Error Handling](#error-handling)

---

## Authentication

Herbst MUD uses **JWT (JSON Web Tokens)** for authentication.

### Login

```http
POST /login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "yourpassword"
}
```

**Response:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user_id": 1,
  "email": "user@example.com"
}
```

### Using the Token

Include the token in the `Authorization` header:

```http
GET /protected/resource
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

### Token Validity

- **Expiration:** 24 hours from issuance
- **Algorithm:** HS256
- **Secret:** Configured via `JWT_SECRET` environment variable

---

## Health & Info

### Health Check

Check if the API is running.

```http
GET /healthz
```

**Response:**
```json
{
  "status": "ok",
  "ssh": "running",
  "db": "connected"
}
```

**Status Codes:**
- `200 OK` - Service is healthy
- `503 Service Unavailable` - Service is down

### OpenAPI Specification

Returns the OpenAPI 3.0 spec for the API.

```http
GET /openapi.json
```

**Response:** `application/json` - Complete OpenAPI specification

---

## Users

### List All Users

```http
GET /users
```

**Authentication:** Required (Admin)

**Response:**
```json
[
  {
    "id": 1,
    "email": "admin@example.com",
    "is_admin": true
  },
  {
    "id": 2,
    "email": "player@example.com",
    "is_admin": false
  }
]
```

### Get User by ID

```http
GET /users/{id}
```

**Authentication:** Required

**Path Parameters:**
- `id` (integer) - User ID

**Response:**
```json
{
  "id": 1,
  "email": "user@example.com",
  "is_admin": false
}
```

**Status Codes:**
- `200 OK` - Success
- `404 Not Found` - User doesn't exist

### Create User

```http
POST /users
Content-Type: application/json

{
  "email": "newuser@example.com",
  "password": "securepassword",
  "isAdmin": false
}
```

**Authentication:** Not required (public registration)

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `email` | string | ✅ | User's email address |
| `password` | string | ✅ | Plain text password (hashed server-side) |
| `isAdmin` | boolean | ❌ | Admin privileges (default: false) |

**Response:**
```json
{
  "id": 3,
  "email": "newuser@example.com",
  "is_admin": false
}
```

**Status Codes:**
- `201 Created` - User created
- `400 Bad Request` - Invalid input
- `409 Conflict` - Email already exists

### Update User

```http
PUT /users/{id}
Content-Type: application/json

{
  "email": "updated@example.com",
  "password": "newpassword",
  "isAdmin": false
}
```

**Authentication:** Required

**Path Parameters:**
- `id` (integer) - User ID

**Request Body:** (All fields optional except password requirement)
- Same as Create User

**Response:** Updated user object

**Status Codes:**
- `200 OK` - Success
- `404 Not Found` - User doesn't exist

### Delete User

```http
DELETE /users/{id}
```

**Authentication:** Required (Admin or own account)

**Path Parameters:**
- `id` (integer) - User ID

**Status Codes:**
- `204 No Content` - Deleted successfully
- `404 Not Found` - User doesn't exist

---

## Characters

### List All Characters

```http
GET /characters
```

**Authentication:** Not required

**Response:**
```json
[
  {
    "id": 1,
    "name": "Gandalf",
    "level": 50,
    "hp": 100,
    "max_hp": 100,
    "room_id": 1,
    "user_id": 1
  }
]
```

### Get Character by ID

```http
GET /characters/{id}
```

**Authentication:** Not required

**Path Parameters:**
- `id` (integer) - Character ID

**Response:**
```json
{
  "id": 1,
  "name": "Gandalf",
  "level": 50,
  "hp": 100,
  "max_hp": 100,
  "strength": 15,
  "dexterity": 12,
  "constitution": 14,
  "intelligence": 18,
  "wisdom": 16,
  "charisma": 15,
  "room_id": 1,
  "user_id": 1,
  "skills": [...],
  "talents": [...],
  "inventory": [...],
  "equipment": {...}
}
```

### Create Character

```http
POST /characters
Content-Type: application/json

{
  "name": "Legolas",
  "level": 1,
  "strength": 14,
  "dexterity": 16,
  "constitution": 12,
  "intelligence": 10,
  "wisdom": 14,
  "charisma": 12,
  "user_id": 1
}
```

**Authentication:** Required

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | ✅ | Character name |
| `level` | integer | ❌ | Starting level (default: 1) |
| `strength` | integer | ❌ | STR stat |
| `dexterity` | integer | ❌ | DEX stat |
| `constitution` | integer | ❌ | CON stat |
| `intelligence` | integer | ❌ | INT stat |
| `wisdom` | integer | ❌ | WIS stat |
| `charisma` | integer | ❌ | CHA stat |
| `user_id` | integer | ✅ | Owner user ID |

**Response:**
```json
{
  "id": 2,
  "name": "Legolas",
  "level": 1,
  "hp": 100,
  "max_hp": 100,
  "room_id": 1
}
```

**Status Codes:**
- `201 Created` - Character created
- `400 Bad Request` - Invalid input

### Update Character

```http
PUT /characters/{id}
Content-Type: application/json

{
  "name": "Legolas the Wise",
  "level": 5
}
```

**Authentication:** Required (Owner)

**Path Parameters:**
- `id` (integer) - Character ID

**Status Codes:**
- `200 OK` - Success
- `403 Forbidden` - Not character owner
- `404 Not Found` - Character doesn't exist

### Delete Character

```http
DELETE /characters/{id}
```

**Authentication:** Required (Owner or Admin)

**Path Parameters:**
- `id` (integer) - Character ID

**Status Codes:**
- `204 No Content` - Deleted successfully
- `404 Not Found` - Character doesn't exist

### Character Login

```http
POST /characters/{id}/login
Authorization: Bearer {jwt_token}
```

**Authentication:** Required

**Description:** Authenticates a character for game session.

**Response:**
```json
{
  "character_id": 1,
  "token": "session_token...",
  "room": {
    "id": 1,
    "name": "Town Square",
    "description": "..."
  }
}
```

---

## Rooms

### List All Rooms

```http
GET /rooms
```

**Authentication:** Not required

**Response:**
```json
[
  {
    "id": 1,
    "name": "Town Square",
    "description": "A bustling town square...",
    "isStartingRoom": true,
    "parent_room_id": null,
    "exits": {
      "north": 2,
      "east": 3,
      "west": 4
    }
  }
]
```

### Get Room by ID

```http
GET /rooms/{id}
```

**Path Parameters:**
- `id` (integer) - Room ID

**Response:**
```json
{
  "id": 1,
  "name": "Town Square",
  "description": "A bustling town square...",
  "isStartingRoom": true,
  "exits": {
    "north": 2,
    "east": 3,
    "west": 4
  },
  "items": [...],
  "characters": [...]
}
```

### Get Room Interior

Returns the rooms nested inside an enclosure room (ADR-0008) in the same orthogonal shape as `GET /rooms` — clients compute layout from exits as today. Outdoor rooms have `parent_room_id: null`; interior rooms carry their enclosure entry room's id.

```http
GET /rooms/{id}/interior
```

**Authentication:** Required (Admin)

**Status Codes:**
- `200 OK` - Interior rooms list (empty array when the enclosure has no interiors)
- `400 Bad Request` - Invalid room id
- `404 Not Found` - Room doesn't exist

### Create Room

```http
POST /rooms
Content-Type: application/json

{
  "name": "The Tavern",
  "description": "A cozy tavern...",
  "isStartingRoom": false,
  "exits": {
    "south": 1
  }
}
```

**Authentication:** Required (Admin)

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | ✅ | Room name |
| `description` | string | ✅ | Room description |
| `isStartingRoom` | boolean | ❌ | New characters spawn here |
| `exits` | object | ❌ | Direction -> Room ID mapping |
| `parent_room_id` | integer | ❌ | ADR-0008: create the room inside this enclosure entry room |

**Query Parameter:** `?world_id=` scopes the new room to a world. When nesting, an absent world inherits the enclosure parent's world — enclosures are world-scoped.

**Rule refusals** return `400` naming the rule: enclosure parent room not found / parent and child must share a world / enclosures are limited to 2 levels (outside → enclosure → room).

### Update Room

```http
PUT /rooms/{id}
Content-Type: application/json

{
  "name": "Updated Tavern",
  "exits": {
    "south": 1,
    "up": 5
  }
}
```

**Authentication:** Required (Admin)

**Enclosure moves (ADR-0008):** `parent_room_id` on the body moves the room — `0` moves it to the outside plane, a parent id moves it into that enclosure, omitting or null leaves it unchanged. Re-sending the current parent is a no-op. Violations return `400` naming the rule (parent not found, cross-world, depth limit, interior-room nesting). Every parent set/unset writes a `room.enclosure` line to the audit log (`GET /api/event-logs`).

**Delete cascade (ADR-0008):** deleting an enclosure room removes its interior rooms with it (FK `ON DELETE CASCADE`); characters inside any removed room are relocated to a default room and foreign exit pointers into the removed rooms are cleaned.

### Delete Room

```http
DELETE /rooms/{id}
```

**Authentication:** Required (Admin)

**Status Codes:**
- `204 No Content` - Deleted successfully
- `404 Not Found` - Room doesn't exist

---

## Equipment

### List Character Equipment

```http
GET /characters/{id}/equipment
```

**Authentication:** Required (Owner)

**Response:**
```json
{
  "head": null,
  "body": {
    "id": 1,
    "name": "Leather Armor",
    "type": "armor",
    "armor_class": 11
  },
  "hands": {
    "id": 2,
    "name": "Iron Sword",
    "type": "weapon",
    "damage": "1d8"
  },
  "feet": null
}
```

### Equip Item (protected)

Slot-aware equip/unequip (TASK-004 / ADR-0005). Routes live under the
protected `/api` group with `AuthMiddleware`; the slot comes from the
equipment template (the instance slot is normalized to it on equip), and
equipping auto-unequips the current occupant of that slot in the same
transaction.

```http
PUT /api/equipment/{itemId}/equip?character_id=42
Authorization: Bearer {token}
```

**Authentication:** Required (JWT; the character must belong to the authenticated user)

**Parameters:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `itemId` (path) | integer | ✅ | Equipment instance ID to equip |
| `character_id` (query) | integer | ✅ | Acting player character (buy-endpoint convention). A JSON body `{character_id}` is accepted as a fallback for legacy callers |

**Rules (single atomic transaction):**
- Character exists, is not an NPC, and belongs to the caller (foreign characters report `404` so they cannot be probed).
- Instance exists and is owned by the character (not the caller's item → `403`).
- Item slot is derived from the equipment template (falls back to the instance slot for untemplated gear) and must be a valid slot (`400`).
- The current occupant of the target slot is automatically unequipped (response lists them in `auto_unequipped`).
- A two-handed weapon in `main_hand` blocks equipping into `off_hand` (`409`); equipping a two-hander auto-unequips the off-hand occupant.

**Success Response (200):**
```json
{
  "success": true,
  "message": "Equipped Leather Boots in feet",
  "item_id": 104,
  "slot": "feet",
  "auto_unequipped": [103],
  "messages": ["Unequipped Leather Boots (worn) from feet"]
}
```

### Unequip Item (protected)

Unequip is always allowed (slot semantics only; ownership and authentication are still enforced).

```http
PUT /api/equipment/{itemId}/unequip?character_id=42
Authorization: Bearer {token}
```

**Success Response (200):**
```json
{
  "success": true,
  "message": "Unequipped Leather Boots from feet",
  "item_id": 104,
  "slot": "feet"
}
```

**Error Responses (both endpoints):**
- `400` — invalid ID, missing/unresolvable `character_id`, invalid slot, or unequipping an item that is not equipped
- `401` — missing or invalid JWT
- `403` — the item exists but belongs to a different character
- `404` — item not found; character not found or not the caller's
- `409` — off-hand equip while a two-handed weapon occupies `main_hand`
- `500` — internal failure (transaction rolled back)

**Client:** `web-client` calls these via `equipItem()` / `unequipItem()` in `web-client/src/lib/api.ts` (used by `EquipmentScreen.tsx`).

### Get Character Inventory

```http
GET /characters/{id}/inventory
```

**Authentication:** Required (Owner)

**Response:**
```json
[
  {
    "id": 3,
    "name": "Health Potion",
    "type": "consumable",
    "quantity": 3,
    "effects": [
      {
        "type": "heal",
        "amount": 25
      }
    ]
  }
]
```

### Use Consumable

```http
POST /characters/{id}/use-item
Content-Type: application/json

{
  "item_id": 3
}
```

**Authentication:** Required (Owner)

---

## Shops

Vendor purchase flow (TASK-002 / ADR-0004). Shops are administered through
the admin shop CRUD under `/api/shops` (JWT + admin); the game client buys
through the player endpoint below.

### Buy Shop Item

```http
POST /api/shops/{shopId}/buy?character_id=42
Authorization: Bearer {token}
Content-Type: application/json

{
  "item_id": 7,
  "quantity": 2
}
```

**Authentication:** Required (JWT; the character must belong to the authenticated user)

**Validation — the transaction commits or rolls back atomically:**
- Character exists, is not an NPC, and belongs to the caller.
- Shop exists and is active, and is in the character's current world.
- A vendor NPC instance for the shop's template stands in the character's room.
- Item belongs to the shop and is enabled; `quantity` is between 1 and 100.
- Shop item stock is decremented only if sufficient stock remains.
- Character gold is debited only if the balance covers `price × quantity` (never negative).
- One owned, unequipped equipment instance is minted per purchased unit.

**Success Response (200):**
```json
{
  "success": true,
  "message": "Bought Rolling Pin x2 for 30 gold.",
  "gold": 170,
  "stock": 8,
  "item": {
    "id": 7,
    "name": "Rolling Pin",
    "equipment_template_id": 12,
    "price": 15,
    "quantity": 8
  },
  "instance_ids": [101, 102]
}
```

**Error Responses:**
- `400` — invalid quantity, malformed request, or missing `character_id` query param
- `401` — missing or invalid JWT
- `402` — insufficient gold (payment failed; transaction rolled back)
- `404` — shop, shop item, or character not found; a character that is not the caller's is also reported as 404
- `409` — business rule: shop closed, item disabled, wrong world, vendor absent, or insufficient stock
- `500` — internal failure (transaction rolled back)

**Client:** `web-client` calls this via `buyItem()` in `web-client/src/lib/api.ts`; the shop screen updates gold, stock, inventory, and the transaction log from the response.

---

## Skills & Talents

### Get Character Skills

```http
GET /characters/{id}/skills
```

**Authentication:** Required (Owner)

**Response:**
```json
[
  {
    "id": 1,
    "name": "Sword Mastery",
    "level": 3,
    "max_level": 5,
    "description": "Increases sword damage"
  }
]
```

### Get Available Talents

```http
GET /characters/{id}/available-talents
```

**Authentication:** Required (Owner)

**Response:**
```json
[
  {
    "id": 1,
    "name": "Power Attack",
    "description": "Next attack deals double damage",
    "cooldown": 3,
    "unlocked": true
  }
]
```

### Equip Talent

```http
POST /characters/{id}/talents/equip
Content-Type: application/json

{
  "talent_id": 1,
  "slot": 1
}
```

**Authentication:** Required (Owner)

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `talent_id` | integer | ✅ | Talent ID |
| `slot` | integer | ✅ | Talent slot (1-6) |

### Unequip Talent

```http
POST /characters/{id}/talents/unequip
Content-Type: application/json

{
  "slot": 1
}
```

**Authentication:** Required (Owner)

---

## Quests

### Quest Definitions (Admin CRUD)

```http
GET    /api/quests              # List all quest definitions
POST   /api/quests              # Create quest definition
GET    /api/quests/{id}          # Get quest definition
PUT    /api/quests/{id}          # Update quest definition
DELETE /api/quests/{id}          # Delete quest definition
```

**Authentication:** Required (Admin)

**Quest Definition Object:**
```json
{
  "id": 1,
  "name": "The Shadows Grow Long",
  "description": "Elder Myrddin has noticed the growing darkness...",
  "prerequisite_quest_ids": [],
  "objectives": [
    { "type": "kill", "target_id": "goblin_shaman", "count": 3, "label": "Kill Goblin Shamans", "hint": "They lurk in the northern caves" }
  ],
  "rewards": { "xp": 500, "item_ids": [], "effect_ids": [], "tag_adds": ["quest_shadows_complete"], "tag_removes": [], "achievement_ids": [] },
  "repeat_mode": "none",
  "cooldown_hours": 0,
  "is_active": true
}
```

### Quest Progress (Game Client)

```http
GET  /api/characters/{id}/quests                    # List character's quest progress
POST /api/characters/{id}/quests                    # Accept a quest (body: { "quest_id": 1 })
PUT  /api/characters/{id}/quests/{questId}/check    # Check progress (body: { "objective_key": "kill:goblin", "count": 1 })
PUT  /api/characters/{id}/quests/{questId}/abandon   # Abandon a quest
POST /api/characters/{id}/quests/check-all           # Bulk check all quests (admin, body: { "objective_type": "kill", "target_id": "goblin_shaman" })
```

**Quest Progress Object:**
```json
{
  "id": 1,
  "character_id": 9,
  "quest_id": 1,
  "quest_name": "The Shadows Grow Long",
  "status": "active",
  "current_step": 0,
  "objective_counts": { "kill:goblin_shaman": 2 },
  "started_at": "2026-05-10T12:00:00Z"
}
```

## Dialog Nodes

### Dialog Node CRUD (Admin)

```http
GET    /api/dialog-nodes                        # List all dialog nodes
POST   /api/dialog-nodes                        # Create dialog node
GET    /api/dialog-nodes/{id}                    # Get dialog node
PUT    /api/dialog-nodes/{id}                    # Update dialog node
DELETE /api/dialog-nodes/{id}                    # Delete dialog node
```

**Authentication:** Required (Admin)

### Dialog Nodes for NPC Template (Public)

```http
GET /api/npc-templates/{templateId}/dialog-nodes  # Get all dialog nodes for an NPC
```

**Dialog Node Object:**
```json
{
  "id": "node_001_greeting",
  "npc_text": "Welcome, traveler. What brings you here?",
  "responses": [
    { "label": "What troubles you?", "next_node_id": "node_002_troubles" },
    { "label": "I'll handle it.", "next_node_id": "node_005_accept", "quest_offer_id": "1" },
    { "label": "[Leave]", "next_node_id": "" }
  ],
  "is_entry": true,
  "entry_condition": "",
  "on_enter_effects": [],
  "npc_template_id": "npc_elder_myrddin"
}
```

## Logs

### Query Logs

```http
GET /api/logs?level=ERROR&service=ssh&limit=100&offset=0
GET /api/logs/services                              # List distinct service names
```

**Authentication:** Required (Admin)

**Query Parameters:** `level`, `service`, `character_id`, `room_id`, `template_id`, `limit` (max 1000), `offset`

### SSE Stream

```http
GET /api/logs/stream?token=<jwt>                    # Real-time log stream via Server-Sent Events
```

The SSE stream requires a valid JWT token as a query parameter (EventSource cannot send headers).

---

## Backups

### Export Database

```http
GET /backup/export
```

**Authentication:** Required (Admin)

**Response:** `application/json` - Full database export

**Description:** Exports all rooms, items, quests, and configuration as JSON.

### Import Database

```http
POST /backup/import
Content-Type: application/json

{
  "rooms": [...],
  "items": [...],
  "quests": [...]
}
```

**Authentication:** Required (Admin)

**Warning:** Import can overwrite existing data.

---

## Error Handling

### Error Response Format

All errors follow this format:

```json
{
  "error": "Error message",
  "code": "ERROR_CODE",
  "details": {
    "field": "Additional context"
  }
}
```

### HTTP Status Codes

| Code | Meaning | Common Causes |
|------|---------|---------------|
| `200 OK` | Success | Request succeeded |
| `201 Created` | Created | Resource created successfully |
| `204 No Content` | No Content | Delete succeeded |
| `400 Bad Request` | Bad Request | Invalid JSON, missing fields |
| `401 Unauthorized` | Unauthorized | Missing/invalid JWT token |
| `403 Forbidden` | Forbidden | Insufficient permissions |
| `404 Not Found` | Not Found | Resource doesn't exist |
| `409 Conflict` | Conflict | Duplicate email, etc. |
| `429 Too Many Requests` | Rate Limited | Too many requests |
| `500 Internal Server Error` | Server Error | Unexpected error |
| `503 Service Unavailable` | Unavailable | Service down |

### Rate Limiting Headers

When rate limiting is triggered:

```http
HTTP/1.1 429 Too Many Requests
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1640000000
Retry-After: 60
```

---

## Code Examples

### cURL Examples

**Login:**
```bash
curl -X POST http://localhost:8080/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"password"}'
```

**Create Character:**
```bash
curl -X POST http://localhost:8080/characters \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{"name":"Frodo","user_id":1}'
```

**List Rooms:**
```bash
curl http://localhost:8080/rooms
```

### JavaScript/TypeScript Example

```typescript
const BASE_URL = 'http://localhost:8080';

// Login
async function login(email: string, password: string) {
  const response = await fetch(`${BASE_URL}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return response.json();
}

// Get character with auth
async function getCharacter(id: number, token: string) {
  const response = await fetch(`${BASE_URL}/characters/${id}`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });
  return response.json();
}
```

### Go Example

```go
package main

import (
    "bytes"
    "encoding/json"
    "net/http"
)

func login(email, password string) (*LoginResponse, error) {
    payload := map[string]string{
        "email":    email,
        "password": password,
    }
    data, _ := json.Marshal(payload)
    
    resp, err := http.Post(
        "http://localhost:8080/login",
        "application/json",
        bytes.NewBuffer(data),
    )
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()
    
    var result LoginResponse
    json.NewDecoder(resp.Body).Decode(&result)
    return &result, nil
}
```

---

## WebSocket Messages

Structured events from `/ws`. Refusal contract (TASK-014):

```json
{
  "type": "refusal",
  "kind": "refusal",
  "text": "You are not allowed in this area",
  "tone": "negative",
  "room": 1421,
  "timestamp": "<unix ms>"
}
```

`tone: "negative"` means client renders red; server mutates no state and blocks the move.

### Player chat frames (ADR-0012)

WS command verbs and the `/api/chat/*` HTTP surface funnel through one chat
service: each accepted message is persisted to `chat_messages`, published to
the bus as `chat.<verb>`, and fanned out by the delivery subscriber as a
single `type:"chat"` frame per live recipient connection.

```json
{
  "type": "chat",
  "kind": "chat",
  "tone": "urgent",
  "channel": "say",
  "from": "Alice",
  "room": 5,
  "text": "Alice says, \"hi\"",
  "data": { "kind": "chat", "channel": "say", "from_id": 101, "from_name": "Alice", "room_id": 5 },
  "timestamp": "<unix ms>"
}
```

- Channels: `say`, `yell`, `shout`, `emote`, `tell`, `whisper`; `tone: "urgent"` marks yell/shout; `room` is omitted for DM frames (`data.to_id` is set instead).
- The server frame is the single echo: chat verb commands answer with no extra output frame and clients add no optimistic line, so the sender sees the formatted text exactly once.
- A recipient who ignores the sender receives no frame; the sender's echo is unaffected.
- Tell/whisper targets resolve by numeric id or case-insensitive name. Offline targets are queued and flushed to the connecting socket on login.

Client→server chat commands (`{type:"command", payload}`): `say <message>`, `yell <message>`, `emote <action>`, `tell <name|id> <message>`, `whisper <name|id> <message>`. The HTTP surface (`POST /api/chat/say|yell|shout|emote|tell|whisper`) drives the identical publish path.

---

🔵 Document version: 2026-04-04
