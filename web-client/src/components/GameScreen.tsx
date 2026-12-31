import { useEffect, useRef, useState, useCallback } from "react";
import { useTheme } from "../lib/theme";
import { type Character, type Ability, type EquipmentItem, getCharacterAbilities, listClasslessAbilities, equipAbility, unequipAbility, deleteCharacter, getCharacterEquipment } from "../lib/api";
import { type CharacterSkill, type CharacterPanelTab, type InventoryItem, type RoomCharacter } from "../lib/types";
import { useMUDConnection } from "../context/MUDConnectionProvider";
import { Button } from "../ui";
import { useCombatEngine, type AbilityData } from "../hooks/useCombatEngine";
import CombatScreen from "./CombatScreen";
import Scrollback from "./Scrollback";
import RoomScreen from "./RoomScreen";
import InputBar, { type InputBarHandle } from "./InputBar";
import CharacterPanel from "./CharacterPanel";
import EquipmentScreen from "./EquipmentScreen";
import ShopScreen from "./ShopScreen";
import ConversationOverlay from "./ConversationOverlay";

export type GameScreenProps = {
  worldId: string;
  worldName: string;
  character: Character;
  onDisconnect: () => void;
  token: string;
};

const HOTKEY_BINDINGS: Record<string, string> = {
  l: "look",
  e: "examine",
};

const INITIAL_SKILLS: readonly CharacterSkill[] = [
  { slot: 1, name: null },
  { slot: 2, name: null },
  { slot: 3, name: null },
  { slot: 4, name: null },
];

const INITIAL_INVENTORY: readonly InventoryItem[] = [];

// Map live equipment rows to the CharacterPanel's InventoryItem shape
// (TASK-004: owned items — equipped ones marked — replace the empty
// placeholder so purchased items appear in the panel).
function toInventoryItems(items: readonly EquipmentItem[]): readonly InventoryItem[] {
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    type: item.slot,
    description: item.description,
    equipped: item.isEquipped,
  }));
}

export default function GameScreen({
  worldId,
  worldName,
  character,
  onDisconnect,
  token,
}: Readonly<GameScreenProps>) {
  const { state, lines, roomScreen, conversation, clearConversation, shopData, clearShopData, vitals, playerState, debugLog, connect, send, pushLocal } =
    useMUDConnection();
  const { theme, toggle } = useTheme();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputBarRef = useRef<InputBarHandle>(null);

  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showDebug, setShowDebug] = useState(false);
  const [expandedRoomId, setExpandedRoomId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<CharacterPanelTab>("inventory");
  const [skills, setSkills] = useState<readonly CharacterSkill[]>(INITIAL_SKILLS);
  const [availableAbilities, setAvailableAbilities] = useState<readonly Ability[]>([]);
  const [combatMode, setCombatMode] = useState(false);
  const [pendingTargets, setPendingTargets] = useState<Set<number>>(new Set());
  const [potionCount] = useState(0);
  const [equipmentOpen, setEquipmentOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [conversationOpen, setConversationOpen] = useState(false);
  const [playerGold, setPlayerGold] = useState<number>(character.gold_credits ?? 0);
  const [inventory, setInventory] = useState<readonly InventoryItem[]>(INITIAL_INVENTORY);
  // TASK-008: engine-consumable ability data (equipped slots), header XP,
  // and a mid-combat vitals override so the header tracks combat.
  const [equippedAbilities, setEquippedAbilities] = useState<readonly AbilityData[]>([]);
  const [playerXP, setPlayerXP] = useState<number | null>(character.xp ?? null);
  const prevXPRef = useRef<number | null>(null);
  const [combatVitals, setCombatVitals] = useState<{
    readonly hp: number;
    readonly maxHP: number;
    readonly stamina: number;
    readonly maxStamina: number;
    readonly mana: number;
    readonly maxMana: number;
  } | null>(null);

  // TASK-008: the engine resolves queued abilities from the character's
  // equipped slot abilities (with their own effects), not the classless list.
  const abilities = equippedAbilities;

  const {
    inCombat,
    targets: combatTargets,
    combatLog,
    round: combatRound,
    queuedAction,
    playerHP: combatPlayerHP,
    playerMana: combatPlayerMana,
    playerMaxMana: combatPlayerMaxMana,
    playerStamina: combatPlayerStamina,
    playerMaxStamina: combatPlayerMaxStamina,
    cooldowns: combatCooldowns,
    startCombat,
    queueAction,
  } = useCombatEngine({
    characterID: character.id,
    characterLevel: character.level,
    characterStrength: 10, // TODO: fetch from server
    initialHP: character.hitpoints,
    initialMaxHP: character.max_hitpoints,
    initialMana: character.mana,
    initialMaxMana: character.max_mana,
    initialStamina: character.stamina,
    initialMaxStamina: character.max_stamina,
    skills,
    // TASK-009: every combat-engine line is tagged kind "combat", so
    // Scrollback hides them precisely (they render in CombatScreen's log).
    onLog: (text) => {
      pushLocal(text, "combat");
    },
    onFleeResult: (text) => {
      // TASK-008 DoD: escape rolls must survive combat exit — routed to
      // scrollback as system lines, not into the hidden combat log.
      pushLocal(text, "system");
    },
    onCombatEnd: () => {
      pushLocal("Combat ended.", "system");
      // TASK-008 (item 5): drop the engine vitals override; the header
      // falls back to server-pushed vitals once combat is over.
      setCombatVitals(null);
      handleSubmit("look");
    },
    onPlayerHPChange: (hp) => {
      // With server-side regen, we don't need to manually update HP
      // The vitals updates from WebSocket will handle this
      void hp;
    },
    // TASK-008 (item 5): engine HP/STA/MANA changes feed the header live.
    onVitals: setCombatVitals,
    abilities,
  });

  const loadAbilities = useCallback(async () => {
    try {
      const [charAbilities, classless] = await Promise.all([
        getCharacterAbilities(character.id),
        listClasslessAbilities(),
      ]);
      setAvailableAbilities(classless);
      // TASK-008: engine-consumable ability data straight from the equipped
      // slots (the server returns costs + per-ability effects there).
      // Classless rows (id/name match) enrich the cast templates.
      const classlessById = new Map(classless.map((a) => [a.id, a]));
      const classlessByName = new Map(classless.map((a) => [a.name.toLowerCase(), a]));
      const slots = charAbilities.slots ?? [];
      const equipped: AbilityData[] = slots
        .filter(Boolean)
        .map((entry) => {
          const tpl = classlessById.get(entry.id) ?? classlessByName.get(entry.name.toLowerCase());
          const abilityKey = (entry as { ability_id?: number }).ability_id ?? entry.id;
          return {
            id: abilityKey,
            name: entry.name,
            description: entry.description,
            casterMessage: tpl?.caster_message ?? entry.caster_message,
            recipientMessage: tpl?.recipient_message ?? entry.recipient_message,
            manaCost: entry.manaCost ?? entry.mana_cost,
            staminaCost: entry.staminaCost ?? entry.stamina_cost,
            cooldown: entry.cooldown,
            effects: (entry.effects ?? []).map((e) => ({
              effectType: e.effectType,
              effectMessage: e.effectMessage,
              target: e.target,
              value: e.value,
              duration: e.duration,
              sortOrder: e.sortOrder,
            })),
          };
        });
      setEquippedAbilities(equipped);
      const newSkills: CharacterSkill[] = [];
      for (let slot = 1; slot <= 4; slot++) {
        const entry = charAbilities.slots[slot] as (Ability & { slot?: number }) | null;
        if (entry?.name) {
          newSkills.push({ slot, name: entry.name });
        } else {
          newSkills.push({ slot, name: null });
        }
      }
      setSkills(newSkills);
    } catch (err) {
      pushLocal(`Failed to load abilities: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  }, [character.id, pushLocal]);

  const handleEquip = useCallback(async (abilityID: number, slot: number) => {
    try {
      await equipAbility(character.id, abilityID, slot);
      pushLocal(`Equipped ability in slot ${slot}`, "system");
      await loadAbilities();
    } catch (err) {
      pushLocal(`Equip failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  }, [character.id, loadAbilities, pushLocal]);

  const handleUnequip = useCallback(async (slot: number) => {
    try {
      await unequipAbility(character.id, slot);
      pushLocal(`Unequipped slot ${slot}`, "system");
      await loadAbilities();
    } catch (err) {
      pushLocal(`Unequip failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  }, [character.id, loadAbilities, pushLocal]);

  const handleDeleteCharacter = useCallback(async () => {
    try {
      await deleteCharacter(character.id);
      pushLocal("Character deleted.", "system");
      onDisconnect();
    } catch (err) {
      pushLocal(`Delete failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  }, [character.id, onDisconnect, pushLocal]);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedRoomId((prev) => (prev === id ? null : id));
  }, []);

  const handleTogglePending = useCallback((id: number) => {
    setPendingTargets((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleConfirmAttack = useCallback(
    async (char: RoomCharacter) => {
      setPendingTargets((prev) => {
        const next = new Set(prev);
        next.delete(char.id);
        return next;
      });
      if (char.id === character.id) {
        pushLocal("You cannot attack yourself.", "error");
        return;
      }
      await startCombat([{ id: char.id, name: char.name, hp: 0, maxHp: 0 }]);
    },
    [startCombat, character.id, pushLocal]
  );

  // TASK-008 (item 3): chat "attack/fight [name]" drives the same
  // startCombat path as the NPC chip click.
  const handleCombatCommand = useCallback(
    (raw: string) => {
      const parts = raw.trim().split(/\s+/);
      const name = parts.slice(1).join(" ").toLowerCase();
      const npcs = ((roomScreen?.characters ?? []) as readonly RoomCharacter[]).filter((c: RoomCharacter) => c.type === "npc");
      if (npcs.length === 0) {
        pushLocal("There is nothing here to attack.", "error");
        return;
      }
      let pick: RoomCharacter | undefined;
      if (name) {
        pick = npcs.find((c) => c.name.toLowerCase().includes(name));
        if (!pick) {
          pushLocal(`There is no ${name} here to attack.`, "error");
          return;
        }
      } else {
        const hostiles = npcs.filter((c) => c.hostile);
        if (hostiles.length === 1) {
          pick = hostiles[0];
        } else if (hostiles.length > 1) {
          pushLocal(`Multiple hostiles here: ${hostiles.map((h) => h.name).join(", ")} — use "attack <name>" or click one.`, "system");
          return;
        } else if (npcs.length === 1) {
          pick = npcs[0];
        } else {
          pushLocal(`Multiple NPCs here — name one: "attack <name>".`, "system");
          return;
        }
      }
      if (pick) void handleConfirmAttack(pick);
    },
    [roomScreen, handleConfirmAttack, pushLocal]
  );

  void worldName;

  // Trigger initial connection when GameScreen mounts
  // The connection is shared via the provider, so this won't create a new connection
  // if one already exists. It just ensures the connection is established.
  useEffect(() => {
    if (state === "connected") return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const { hostname, port } = window.location;
    const wsHost = port === "8080" || port === "5174" || port === "5173" ? `${hostname}:8080` : hostname;
    const url = `${protocol}//${wsHost}/ws?token=${encodeURIComponent(token)}&character_id=${character.id}`;
    connect(url);
    // Note: no disconnect cleanup here - the provider manages connection lifecycle
  }, [connect, token, character.id]); // Removed state from deps to prevent reconnect storm

  const loadInventory = useCallback(async () => {
    try {
      const items = await getCharacterEquipment(character.id);
      setInventory(toInventoryItems(items));
    } catch (err) {
      pushLocal(`Failed to load inventory: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  }, [character.id, pushLocal]);

  // Load abilities when connected and once after mount
  useEffect(() => {
    if (state === "connected") {
      loadAbilities();
      loadInventory();
    }
  }, [state, loadAbilities, loadInventory]);

  // TASK-008 (item 2): server pushes gold/XP/vitals after kills (and on
  // connect) — sync header state and announce XP gains. XP is kept
  // monotonic so a stale push can never walk the header backwards.
  useEffect(() => {
    if (!playerState) return;
    setPlayerGold(playerState.gold);
    const prev = prevXPRef.current;
    const next = prev != null ? Math.max(prev, playerState.xp) : playerState.xp;
    if (prev != null && next > prev) {
      pushLocal(`✦ +${next - prev} XP`, "system");
    }
    prevXPRef.current = next;
    setPlayerXP(next);
  }, [playerState, pushLocal]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines]);

  const handleSubmit = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      pushLocal(`> ${text}`, "input");
      setCommandHistory((prev) => [text, ...prev].slice(0, 50));
      setHistoryIndex(-1);
      // TASK-008 (item 3): chat attack/fight starts combat client-side,
      // same path as the NPC chip click, instead of the server stub.
      const base = text.trim().split(/\s+/)[0].toLowerCase();
      if (base === "attack" || base === "fight") {
        handleCombatCommand(text);
        return;
      }
      // "shop" command is sent to server — server responds with shop payload
      send("command", text.trim());
    },
    [send, pushLocal, handleCombatCommand],
  );

  // Handle shop data from WebSocket — open shop screen when server sends shop payload
  useEffect(() => {
    if (shopData) {
      setShopOpen(true);
    }
  }, [shopData]);

  // Handle conversation screen from WebSocket
  useEffect(() => {
    if (conversation && conversation.npc_name) {
      setConversationOpen(true);
    } else if (roomScreen) {
      // Close conversation when we get a room screen
      setConversationOpen(false);
    }
  }, [conversation, roomScreen]);

  const closePanel = useCallback(() => {
    setPanelOpen(false);
  }, []);

  // Swipe-to-close for mobile panel
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    setTouchStartX(e.touches[0].clientX);
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartX == null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX;
    if (deltaX > 80) {
      closePanel();
    }
    setTouchStartX(null);
  }, [touchStartX, closePanel]);

  // Resizable mobile sidebar
  const [panelWidth, setPanelWidth] = useState(320);
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartXRef = useRef(0);
  const resizeStartWidthRef = useRef(320);

  const startResize = useCallback((clientX: number) => {
    setIsResizing(true);
    resizeStartXRef.current = clientX;
    resizeStartWidthRef.current = panelWidth;
  }, [panelWidth]);

  const handleResizeTouchStart = useCallback((e: React.TouchEvent) => {
    startResize(e.touches[0].clientX);
  }, [startResize]);

  const handleResizeMouseDown = useCallback((e: React.MouseEvent) => {
    startResize(e.clientX);
  }, [startResize]);

  useEffect(() => {
    if (!isResizing) return;
    const handleMove = (clientX: number) => {
      const delta = resizeStartXRef.current - clientX;
      const next = Math.max(200, Math.min(320, window.innerWidth - 40, resizeStartWidthRef.current + delta));
      setPanelWidth(next);
    };
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      handleMove(e.touches[0].clientX);
    };
    const onMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      handleMove(e.clientX);
    };
    const onEnd = () => setIsResizing(false);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("touchend", onEnd);
    window.addEventListener("mouseup", onEnd);
    return () => {
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("mouseup", onEnd);
    };
  }, [isResizing]);

  const handleSkillSwap = useCallback((from: number, to: number) => {
    setSkills((prev) => {
      const arr = prev.map((s) => ({ ...s }));
      const a = arr.find((s) => s.slot === from);
      const b = arr.find((s) => s.slot === to);
      if (a && b) {
        const tmp = a.name;
        a.name = b.name;
        b.name = tmp;
      }
      return arr;
    });
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase();

      if (key === "/") {
        e.preventDefault();
        inputBarRef.current?.focus();
        return;
      }

      if (inCombat) {
        if (key >= "1" && key <= "4") {
          e.preventDefault();
          const sk = skills.find((s) => s.slot === Number(key));
          queueAction(sk?.name ?? "attack");
          return;
        }
        if (key === "5" || key === "r") {
          e.preventDefault();
          queueAction("use potion");
          return;
        }
        if (key === "f") {
          e.preventDefault();
          queueAction("flee");
          return;
        }
        return; // block all other keys in combat
      }

      if (key === "tab") { e.preventDefault(); setCombatMode((v) => !v); return; }
      if (key === "l") { e.preventDefault(); handleSubmit("look"); return; }
      if (key === "e") { e.preventDefault(); handleSubmit("examine"); return; }
      // TASK-008 (item 3): F outside combat starts a fight — same path as
      // the NPC chip click and the chat command.
      if (key === "f") { e.preventDefault(); handleCombatCommand("fight"); return; }
      if (HOTKEY_BINDINGS[key]) { e.preventDefault(); handleSubmit(HOTKEY_BINDINGS[key]); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handleSubmit, handleCombatCommand, inCombat, queueAction, skills]);

  const handleTapExit = useCallback(
    (exit: { direction: string; label: string }) => {
      pushLocal(`Moving ${exit.direction} toward ${exit.label}...`, "system");
      setExpandedRoomId(null);
      handleSubmit(exit.direction);
    },
    [handleSubmit, pushLocal],
  );

  const handleConversationChoice = useCallback(
    (index: number) => {
      if (!conversation) return;
      send("command", `dialog ${conversation.npc_template_id} ${conversation.current_node_id} ${index + 1}`);
    },
    [conversation, send],
  );

  return (
    <div
      className="flex flex-col w-full bg-background text-foreground font-mono overflow-hidden game-screen-root"
      style={{ height: "100dvh" }}
    >
      <header className="shrink-0 flex items-center justify-between px-3 py-2 border-b border-border bg-surface" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setEquipmentOpen(true)}
            className="font-bold text-accent hover:underline cursor-pointer bg-transparent border-0 p-0"
            title="Open equipment"
          >
            {character.name}
          </button>
          <span className="text-muted">&bull;</span>
          <span className="text-muted">Lv.{character.level}</span>
          <span className="text-muted">&bull;</span>
          <span className="text-danger">
            HP {combatVitals?.hp ?? vitals?.hp ?? character.hitpoints}/{combatVitals?.maxHP ?? vitals?.max_hp ?? character.max_hitpoints}
          </span>
          <span className="text-muted">&bull;</span>
          <span className="text-warning">
            STA {combatVitals?.stamina ?? vitals?.stamina ?? character.stamina}/{combatVitals?.maxStamina ?? vitals?.max_stamina ?? character.max_stamina}
          </span>
          <span className="text-muted">&bull;</span>
          <span className="text-info">
            MANA {combatVitals?.mana ?? (inCombat ? combatPlayerMana : (vitals?.mana ?? character.mana))}/{combatVitals?.maxMana ?? (inCombat ? combatPlayerMaxMana : (vitals?.max_mana ?? character.max_mana))}
          </span>
          <span className="text-muted">&bull;</span>
          <span className="text-success">
            GOLD {playerGold}
          </span>
          <span className="text-muted">&bull;</span>
          <span className="text-muted">
            XP {playerXP ?? "—"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPanelOpen(v => !v)}
            title={panelOpen ? "Close inventory panel" : "Open inventory panel"}
            aria-label={panelOpen ? "Close inventory panel" : "Open inventory panel"}
            aria-expanded={panelOpen}
            className="min-h-[40px] px-3 focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span aria-hidden="true">{panelOpen ? "❮" : "❯"}</span>
            <span>{panelOpen ? "Close" : "Inventory"}</span>
          </Button>
          <span
            className="px-2 py-0.5 rounded border border-border text-[10px]"
            style={{
              color:
                state === "connected"
                  ? "var(--mud-success)"
                  : state === "connecting"
                    ? "var(--mud-warning)"
                    : "var(--mud-danger)",
            }}
          >
            {state === "connected"
              ? "\u25cf online"
              : state === "connecting"
                ? "\u25d0 connecting..."
                : "\u25cb offline"}
          </span>
          <Button variant="ghost" size="sm" onClick={() => setCombatMode((v) => !v)} disabled={inCombat} title="Toggle combat mode (Tab)">
            {combatMode ? "⚔️" : "🛡️"}
          </Button>
          <Button variant="ghost" size="sm" onClick={toggle}>
            {theme === "dark" ? "\uD83C\uDF19" : "\u2600\uFE0F"}
          </Button>
          <Button
            variant={showDebug ? "primary" : "ghost"}
            size="sm"
            onClick={() => setShowDebug((v) => !v)}
            title="Toggle debug log"
          >
            {"\uD83E\uDEB2"}
          </Button>
          <Button variant="danger" size="sm" onClick={onDisconnect}>
            Disconnect
          </Button>
        </div>
      </header>

      {/* Main area: mobile gets panel overlay, desktop gets side-by-side */}
      <div className="flex-1 min-h-0 flex relative">
        {/* Scrollback + Room panel column */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 pt-2">
            <Scrollback lines={lines} />
          </div>

          {inCombat ? (
            <CombatScreen
              round={combatRound}
              targets={combatTargets}
              combatLog={combatLog}
              queuedAction={queuedAction}
              playerHP={combatVitals?.hp ?? vitals?.hp ?? combatPlayerHP}
              playerMaxHP={combatVitals?.maxHP ?? vitals?.max_hp ?? character.max_hitpoints}
              playerStamina={combatVitals?.stamina ?? vitals?.stamina ?? combatPlayerStamina}
              playerMaxStamina={combatVitals?.maxStamina ?? vitals?.max_stamina ?? combatPlayerMaxStamina}
              playerMana={combatVitals?.mana ?? combatPlayerMana}
              playerMaxMana={combatVitals?.maxMana ?? combatPlayerMaxMana}
              skills={skills}
              skillMeta={equippedAbilities}
              cooldowns={combatCooldowns}
              potionCount={potionCount}
              onSkill={(slot) => {
                const sk = skills.find((s) => s.slot === slot);
                queueAction(sk?.name ?? "attack");
              }}
              onPotion={() => queueAction("use potion")}
              onFlee={() => queueAction("flee")}
            />
          ) : conversationOpen && conversation ? (
            <ConversationOverlay
              npcName={conversation.npc_name}
              nodes={new Map(Object.entries(conversation.nodes))}
              currentNodeId={conversation.current_node_id}
              onChoice={(index) => handleConversationChoice(index)}
              onClose={() => {
                clearConversation();
                setConversationOpen(false);
              }}
            />
          ) : shopOpen && shopData ? (
            <ShopScreen
              shop={shopData}
              characterId={character.id}
              onTransactionLog={(text) => pushLocal(text, "system")}
              onShopClose={() => {
                setShopOpen(false);
                clearShopData();
                void loadInventory();
              }}
              onGoldChange={setPlayerGold}
            />
          ) : roomScreen ? (
            <RoomScreen
              room={roomScreen}
              inCombat={inCombat}
              onTapExit={handleTapExit}
              onCommand={handleSubmit}
              expandedId={expandedRoomId}
              onToggleExpand={handleToggleExpand}
              pendingTargets={pendingTargets}
              onTogglePending={handleTogglePending}
              onConfirmAttack={handleConfirmAttack}
              selfCharacterId={character.id}
            />
          ) : (
            <div className="shrink-0 bg-surface border-t border-border px-3 py-4 text-center text-xs text-muted">
              {state === "connecting"
                ? "Connecting to world..."
                : state === "connected"
                  ? "Waiting for room data..."
                  : "Disconnected"}
            </div>
          )}
        </div>

        {/* Desktop sidebar panel - sizes to content up to 320px wide; height stays viewport-bounded with internal scroll */}
        {panelOpen && (
          <div
            className="hidden md:flex shrink-0 max-h-full border-l border-border"
            style={{ width: "fit-content", maxWidth: "320px" }}
          >
            <CharacterPanel
              activeTab={panelTab}
              onTabChange={setPanelTab}
              onClose={closePanel}
              characterId={character.id}
              characterName={character.name}
              skills={skills}
              onSkillSwap={handleSkillSwap}
              inventory={inventory}
              availableAbilities={availableAbilities}
              onEquip={handleEquip}
              onUnequip={handleUnequip}
              onDelete={handleDeleteCharacter}
            />
          </div>
        )}
      </div>

      {/* Mobile overlay panel - user-resizable, capped at 320px and the viewport */}
      {panelOpen && (
        <div className="flex md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={closePanel} />
          <div
            className="relative ml-auto bg-surface border-l border-border flex flex-col"
            style={{ width: Math.min(panelWidth, 320, window.innerWidth - 40) }}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {/* Resize handle */}
            <div
              className="absolute left-0 top-0 bottom-0 w-4 -ml-2 z-10 flex items-center justify-center cursor-ew-resize touch-none"
              onTouchStart={handleResizeTouchStart}
              onMouseDown={handleResizeMouseDown}
            >
              <div className="w-1 h-8 rounded-full bg-border" />
            </div>
            <CharacterPanel
              activeTab={panelTab}
              onTabChange={setPanelTab}
              onClose={closePanel}
              characterId={character.id}
              characterName={character.name}
              skills={skills}
              onSkillSwap={handleSkillSwap}
              inventory={inventory}
              availableAbilities={availableAbilities}
              onEquip={handleEquip}
              onUnequip={handleUnequip}
              onDelete={handleDeleteCharacter}
            />
          </div>
        </div>
      )}

      <InputBar
        ref={inputBarRef}
        onSubmit={handleSubmit}
        history={commandHistory}
        historyIndex={historyIndex}
        setHistoryIndex={setHistoryIndex}
      />

      {equipmentOpen && (
        <EquipmentScreen
          character={character}
          worldId={worldId}
          onClose={() => {
            setEquipmentOpen(false);
            void loadInventory();
          }}
        />
      )}

      {showDebug && (
        <div
          className="shrink-0 border-t border-border bg-black/40"
          style={{ maxHeight: "160px" }}
        >
          <div className="flex items-center justify-between px-3 py-1 border-b border-border/50">
            <span className="text-[10px] text-muted uppercase tracking-wider">
              Debug Log ({debugLog.length})
            </span>
            <Button variant="ghost" size="sm" onClick={() => setShowDebug(false)}>
              Close
            </Button>
          </div>
          <div
            className="overflow-y-auto px-3 py-2 space-y-1"
            style={{ maxHeight: "120px" }}
          >
            {debugLog.length === 0 ? (
              <span className="text-[10px] text-muted italic">
                No debug entries yet...
              </span>
            ) : (
              debugLog.map((entry) => (
                <div key={entry.id} className="flex gap-2 text-[10px] leading-tight">
                  <span className="shrink-0 opacity-60">
                    {new Date(entry.timestamp).toLocaleTimeString("en-US", {
                      hour12: false,
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                  <span
                    className={`shrink-0 px-1 rounded font-bold ${
                      entry.direction === "send"
                        ? "bg-success/20 text-success"
                        : entry.direction === "recv"
                          ? "bg-info/20 text-info"
                          : entry.direction === "state"
                            ? "bg-warning/20 text-warning"
                            : entry.direction === "error"
                              ? "bg-danger/20 text-danger"
                              : "bg-muted/20 text-muted"
                    }`}
                  >
                    {entry.direction.toUpperCase()}
                  </span>
                  <span className="text-foreground truncate" title={entry.payload}>
                    {entry.label}
                    {entry.payload ? ` \u2192 ${entry.payload}` : ""}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}