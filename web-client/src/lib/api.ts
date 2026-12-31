import type { ShopItem, ShopSession } from "./types";

const API_BASE = (() => {
  // Production build override (set at docker build time)
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  // Same-origin in production (nginx reverse-proxy), port 8080 for local dev
  const { protocol, hostname, port } = window.location;
  if (port === "8080") return `${protocol}//${hostname}:8080`;
  if (port === "5174" || port === "5173") return `${protocol}//${hostname}:8080`;
  return `${protocol}//${hostname}`;
})();

function getToken(): string | null {
  return localStorage.getItem("herbst_token");
}

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) {
    return { ...h, Authorization: `Bearer ${token}` };
  }
  return h;
}

export type AbilityEffect = {
  readonly effectType: string;
  readonly target: string;
  readonly value: number;
  readonly effectMessage?: string;
  readonly damageSubtype?: string;
  readonly duration?: number;
  readonly scalingStat?: string;
  readonly scalingRatio?: number;
  readonly sortOrder?: number;
};

export type Ability = {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly ability_type: string;
  readonly cost: number;
  readonly cooldown: number;
  readonly mana_cost: number;
  readonly stamina_cost: number;
  readonly hp_cost: number;
  readonly caster_message?: string;
  readonly recipient_message?: string;
  readonly effects?: readonly AbilityEffect[];
  // Some endpoints (character ability slots) return camelCase variants.
  readonly casterMessage?: string;
  readonly recipientMessage?: string;
  readonly manaCost?: number;
  readonly staminaCost?: number;
};

export type User = {
  readonly id: number;
  readonly email: string;
  readonly is_admin: boolean;
  readonly allowed_worlds: string;
};

export type World = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly status?: string;
};

export type Character = {
  readonly id: number;
  readonly name: string;
  readonly isNPC: boolean;
  readonly is_admin: boolean;
  readonly currentRoomId: number;
  readonly currentWorld: string;
  readonly hitpoints: number;
  readonly max_hitpoints: number;
  readonly stamina: number;
  readonly max_stamina: number;
  readonly mana: number;
  readonly max_mana: number;
  readonly race: string;
  readonly gender: string;
  readonly level: number;
  readonly class: string;
  readonly gold_credits?: number;
  readonly xp?: number;
};

export type Race = {
  readonly name: string;
  readonly display_name: string;
  readonly description: string;
  readonly stat_modifiers: Readonly<Record<string, unknown>>;
  readonly skill_grants: Readonly<Record<string, unknown>>;
  readonly equipment_slots: readonly string[];
};

export type EquipmentItem = {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly slot: string;
  readonly level: number;
  readonly weight: number;
  readonly isEquipped: boolean;
  readonly rarity: string;
  readonly color: string;
  readonly armor_rating: number;
  readonly armor_type: string;
  readonly damage_dice_count: number;
  readonly damage_dice_sides: number;
  readonly damage_bonus: number;
  readonly damage_type: string;
  readonly weapon_type: string;
  readonly is_two_handed: boolean;
  readonly ownerId: number | null;
};

export type Gender = {
  readonly name: string;
  readonly display_name: string;
  readonly subject_pronoun: string;
  readonly object_pronoun: string;
  readonly possessive_pronoun: string;
};

export type Class = {
  readonly name: string;
  readonly display_name: string;
  readonly description: string;
  readonly source?: string;
};

export async function login(email: string, password: string): Promise<{ readonly token: string; readonly user: User }> {
  const res = await fetch(`${API_BASE}/users/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Login failed" }));
    throw new Error(err.error || "Login failed");
  }
  const data = await res.json();
  return { token: data.token, user: data };
}

export async function me(): Promise<User> {
  const res = await fetch(`${API_BASE}/users/me`, {
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Session invalid" }));
    throw new Error(err.error || "Session invalid");
  }
  return res.json();
}

export async function listWorlds(): Promise<{ readonly worlds: readonly World[]; readonly count: number }> {
  const res = await fetch(`${API_BASE}/admin/export/worlds`, {
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load worlds" }));
    throw new Error(err.error || "Failed to load worlds");
  }
  // The export endpoint returns numeric ids; World.id is a string everywhere
  // downstream (world-scoped query params, character creation body). Normalize
  // at the boundary so the type reflects the wire truth.
  const body: { readonly worlds: readonly (Omit<World, "id"> & { readonly id: string | number })[]; readonly count: number } = await res.json();
  return {
    worlds: body.worlds.map((w): World => ({ ...w, id: String(w.id) })),
    count: body.count,
  };
}

export async function listMyCharacters(): Promise<readonly Character[]> {
  const res = await fetch(`${API_BASE}/api/me/characters`, {
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load characters" }));
    throw new Error(err.error || "Failed to load characters");
  }
  return res.json();
}

export async function createCharacter(input: {
  readonly name: string;
  readonly race: string;
  readonly gender: string;
  readonly world: string;
  readonly class?: string;
}): Promise<Character> {
  const res = await fetch(`${API_BASE}/api/me/characters`, {
    method: "POST",
    headers: headers(),
    // Server binds world as a Go string; guard against a numeric id arriving
    // through the (runtime-honest) world picker.
    body: JSON.stringify({ ...input, world: String(input.world) }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to create character" }));
    throw new Error(err.error || "Failed to create character");
  }
  return res.json();
}

export async function listRaces(worldId?: string): Promise<readonly Race[]> {
  const qs = worldId ? `?world_id=${encodeURIComponent(worldId)}` : "";
  const res = await fetch(`${API_BASE}/races${qs}`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load races" }));
    throw new Error(err.error || "Failed to load races");
  }
  return res.json();
}

export async function listGenders(worldId?: string): Promise<readonly Gender[]> {
  const qs = worldId ? `?world_id=${encodeURIComponent(worldId)}` : "";
  const res = await fetch(`${API_BASE}/genders${qs}`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load genders" }));
    throw new Error(err.error || "Failed to load genders");
  }
  return res.json();
}

export async function listClasses(worldId?: string): Promise<readonly Class[]> {
  const qs = worldId ? `?world_id=${worldId}` : "";
  const res = await fetch(`${API_BASE}/classes${qs}`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load classes" }));
    throw new Error(err.error || "Failed to load classes");
  }
  return res.json();
}

export async function listClasslessAbilities(): Promise<readonly Ability[]> {
  const res = await fetch(`${API_BASE}/abilities/classless`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load abilities" }));
    throw new Error(err.error || "Failed to load abilities");
  }
  const data = await res.json() as { abilities: readonly Ability[] };
  return data.abilities;
}

export async function getCharacterAbilities(charID: number): Promise<{ slots: (Ability & { slot: number })[] }> {
  const res = await fetch(`${API_BASE}/characters/${charID}/abilities`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load character abilities" }));
    throw new Error(err.error || "Failed to load character abilities");
  }
  return res.json();
}

export async function equipAbility(charID: number, abilityID: number, slot: number): Promise<void> {
  const res = await fetch(`${API_BASE}/characters/${charID}/abilities`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ ability_id: abilityID, slot }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to equip ability" }));
    throw new Error(err.error || "Failed to equip ability");
  }
}

export async function unequipAbility(charID: number, slot: number): Promise<void> {
  const res = await fetch(`${API_BASE}/characters/${charID}/abilities/${slot}`, {
    method: "DELETE",
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to unequip ability" }));
    throw new Error(err.error || "Failed to unequip ability");
  }
}

export async function getCombatStatus(charID: number): Promise<{ hp: number; maxHp: number; isNPC: boolean; level?: number }> {
  const res = await fetch(`${API_BASE}/characters/${charID}/combat-status`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load combat status" }));
    throw new Error(err.error || "Failed to load combat status");
  }
  return res.json();
}

export async function applyDamage(
  charID: number,
  damage: number,
  attackerID?: number,
): Promise<{ id: number; hp: number; maxHp: number; defeated: boolean; gold_dropped?: number; is_npc: boolean; npc_template_id: string; immortal?: boolean; message?: string; messages?: readonly string[] }> {
  const body: Record<string, unknown> = { damage };
  if (attackerID != null && attackerID > 0) body.attacker_id = attackerID;
  const res = await fetch(`${API_BASE}/characters/${charID}/damage`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to apply damage" }));
    throw new Error(err.error || "Failed to apply damage");
  }
  return res.json();
}

export async function healCharacter(charID: number, amount: number): Promise<{ hp: number; maxHp: number }> {
  const res = await fetch(`${API_BASE}/characters/${charID}/heal`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to heal" }));
    throw new Error(err.error || "Failed to heal");
  }
  return res.json();
}

export async function adjustMana(charID: number, amount: number): Promise<{ id: number; mana: number; maxMana: number }> {
  const res = await fetch(`${API_BASE}/characters/${charID}/mana`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to adjust mana" }));
    throw new Error(err.error || "Failed to adjust mana");
  }
  return res.json();
}

export async function adjustStamina(charID: number, amount: number): Promise<{ id: number; stamina: number; maxStamina: number }> {
  const res = await fetch(`${API_BASE}/characters/${charID}/stamina`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to adjust stamina" }));
    throw new Error(err.error || "Failed to adjust stamina");
  }
  return res.json();
}

export async function getCharacterEquipment(charID: number): Promise<readonly EquipmentItem[]> {
  const res = await fetch(`${API_BASE}/equipment?ownerId=${charID}`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to load equipment" }));
    console.error({ endpoint: `/equipment?ownerId=${charID}`, status: res.status, body: err, characterID: charID });
    throw new Error(err.error || "Failed to load equipment");
  }
  return res.json();
}

export async function equipItem(itemID: number, charID: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/equipment/${itemID}/equip?character_id=${charID}`, {
    method: "PUT",
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to equip item" }));
    console.error({ endpoint: `/api/equipment/${itemID}/equip`, status: res.status, body: err, characterID: charID });
    throw new Error(err.error || "Failed to equip item");
  }
}

export async function unequipItem(itemID: number, charID: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/equipment/${itemID}/unequip?character_id=${charID}`, {
    method: "PUT",
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to unequip item" }));
    console.error({ endpoint: `/api/equipment/${itemID}/unequip`, status: res.status, body: err, characterID: charID });
    throw new Error(err.error || "Failed to unequip item");
  }
}

export async function deleteCharacter(id: number): Promise<void> {
  const res = await fetch(`${API_BASE}/characters/${id}`, {
    method: "DELETE",
    headers: headers(),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to delete character" }));
    throw new Error(err.error || "Failed to delete character");
  }
}

// ─── Shop API (NPC-006 - Vendor NPCs) ───────────────────────────────────────

export async function openShop(npcID: number): Promise<ShopSession> {
  const res = await fetch(`${API_BASE}/api/npcs/${npcID}/shop`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to open shop" }));
    throw new Error(err.error || "Failed to open shop");
  }
  return res.json();
}

export async function getShopItems(shopID: number): Promise<readonly ShopItem[]> {
  const res = await fetch(`${API_BASE}/api/shops/${shopID}/items`, { headers: headers() });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to get shop items" }));
    throw new Error(err.error || "Failed to get shop items");
  }
  const data = await res.json() as { items: readonly ShopItem[] };
  return data.items;
}

export type BuyItemResult = {
  readonly success: boolean;
  readonly message: string;
  readonly gold: number;
  readonly stock: number;
  readonly item: {
    readonly id: number;
    readonly name: string;
    readonly equipment_template_id: number;
    readonly price: number;
    readonly quantity: number;
  };
  readonly instance_ids: readonly number[];
};

export async function buyItem(shopID: number, itemID: number, quantity: number, characterID: number): Promise<BuyItemResult> {
  const res = await fetch(`${API_BASE}/api/shops/${shopID}/buy?character_id=${characterID}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ item_id: itemID, quantity }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to buy item" }));
    throw new Error(err.error || "Failed to buy item");
  }
  return res.json();
}

export async function sellItem(shopID: number, itemID: number, quantity: number): Promise<{ success: boolean; message: string; gold: number }> {
  const res = await fetch(`${API_BASE}/api/shops/${shopID}/sell`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ item_id: itemID, quantity }),
  });
  if (!res.ok) {
    const err = await res.json().catch((): { readonly error: string } => ({ error: "Failed to sell item" }));
    throw new Error(err.error || "Failed to sell item");
  }
  return res.json();
}