import { useCallback, useEffect, useRef, useState } from "react";
import type { CombatTarget, CombatLogEntry, CharacterSkill } from "../lib/types";
import type { EquipmentItem } from "../lib/api";
import { getCombatStatus, applyDamage, healCharacter, getCharacterEquipment, adjustMana, adjustStamina } from "../lib/api";
import {
  rollD20,
  calculatePlayerDamage,
  calculateEnemyDamage,
  calculateEnemyAC,
  getDexModifier,
  attemptFlee,
} from "../lib/combat";

const TICK_MS = 1500;

// AbilityData represents an ability for combat display. Each ability now
// carries its own effects (TASK-008) so the engine resolves the right
// effect for the queued ability instead of falling back to a global list.
export type AbilityData = {
  readonly id: number;
  readonly name: string;
  readonly description?: string;
  readonly casterMessage?: string;
  readonly recipientMessage?: string;
  readonly manaCost?: number;
  readonly staminaCost?: number;
  readonly cooldown?: number;
  readonly effects?: readonly EffectData[];
};

// EffectData represents an ability effect.
export type EffectData = {
  readonly effectType: string;
  readonly effectMessage?: string;
  readonly target: string;
  readonly value: number;
  readonly duration?: number;
  readonly sortOrder?: number;
};

type Props = {
  characterID: number;
  characterLevel: number;
  characterStrength: number;
  initialHP: number;
  initialMaxHP: number;
  initialMana: number;
  initialMaxMana: number;
  initialStamina: number;
  initialMaxStamina: number;
  skills: readonly CharacterSkill[];
  onLog: (text: string, kind: CombatLogEntry["kind"]) => void;
  // Escape-roll outcome must reach scrollback even after the combat panel
  // closes (kind "flee" lines are hidden from scrollback by design).
  onFleeResult?: (text: string) => void;
  onCombatEnd: () => void;
  onPlayerHPChange: (hp: number) => void;
  // Optional: push merged vitals whenever the engine changes HP/STA/MANA
  // so the header stays in sync mid-combat (TASK-008 item 5).
  onVitals?: (v: {
    hp: number;
    maxHP: number;
    stamina: number;
    maxStamina: number;
    mana: number;
    maxMana: number;
  }) => void;
  // Optional: pass ability details (now with per-ability effects)
  abilities?: readonly AbilityData[];
};

export function useCombatEngine({
  characterID,
  characterLevel,
  characterStrength,
  initialHP,
  initialMaxHP,
  initialMana,
  initialMaxMana,
  initialStamina,
  initialMaxStamina,
  onLog,
  onFleeResult,
  onCombatEnd,
  onPlayerHPChange,
  onVitals,
  abilities = [],
}: Props) {
  const [inCombat, setInCombat] = useState(false);
  const [targets, setTargets] = useState<CombatTarget[]>([]);
  const [combatLog, setCombatLog] = useState<CombatLogEntry[]>([]);
  const [round, setRound] = useState(0);
  const [queuedAction, setQueuedAction] = useState<string | null>(null);
  const [playerHP, setPlayerHP] = useState(initialHP);
  const [playerMana, setPlayerMana] = useState(initialMana);
  const [playerMaxMana, setPlayerMaxMana] = useState(initialMaxMana);
  const [playerStamina, setPlayerStamina] = useState(initialStamina);
  const [playerMaxStamina, setPlayerMaxStamina] = useState(initialMaxStamina);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});

  const targetsRef = useRef(targets);
  const playerHPRef = useRef(playerHP);
  const playerManaRef = useRef(playerMana);
  const playerStaminaRef = useRef(playerStamina);
  const playerMaxManaRef = useRef(playerMaxMana);
  const playerMaxStaminaRef = useRef(playerMaxStamina);
  const cooldownsRef = useRef(cooldowns);
  const stunnedRoundsRef = useRef<Record<number, number>>({});
  const inCombatRef = useRef(inCombat);
  const roundRef = useRef(round);
  const queuedRef = useRef(queuedAction);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isProcessingRef = useRef(false);

  targetsRef.current = targets;
  playerHPRef.current = playerHP;
  playerManaRef.current = playerMana;
  playerStaminaRef.current = playerStamina;
  playerMaxManaRef.current = playerMaxMana;
  playerMaxStaminaRef.current = playerMaxStamina;
  cooldownsRef.current = cooldowns;
  inCombatRef.current = inCombat;
  roundRef.current = round;
  queuedRef.current = queuedAction;

  // pushVitals notifies the host (header) of every HP/STA/MANA change.
  const pushVitals = useCallback(() => {
    onVitals?.({
      hp: playerHPRef.current,
      maxHP: initialMaxHP,
      stamina: playerStaminaRef.current,
      maxStamina: playerMaxStaminaRef.current,
      mana: playerManaRef.current,
      maxMana: playerMaxManaRef.current,
    });
  }, [onVitals, initialMaxHP]);

  const addLog = useCallback(
    (text: string, kind: CombatLogEntry["kind"]) => {
      const entry: CombatLogEntry = { timestamp: Date.now(), text, kind };
      setCombatLog((prev) => [...prev.slice(-99), entry]);
      onLog(text, kind);
    },
    [onLog]
  );

  // formatCombatMessage generates the combat message based on ability templates
  const formatCombatMessage = useCallback((ability: AbilityData, effect: EffectData, targetName: string): string => {
    // Priority: CasterMessage -> RecipientMessage -> EffectMessage -> Default

    // Helper to replace all placeholders
    const replacePlaceholders = (msg: string): string => {
      return msg
        .replace("{actor}", "You")
        .replace("{recipient}", targetName)
        .replace("{target}", targetName)
        .replace("{targetName}", targetName)
        .replace("{abilityName}", ability.name)
        .replace("{skillName}", ability.name)
        .replace("{effectType}", effect.effectType)
        .replace("{value}", String(effect.value));
    };

    if (ability.casterMessage) {
      return replacePlaceholders(ability.casterMessage);
    }

    if (targetName && ability.recipientMessage) {
      return replacePlaceholders(ability.recipientMessage);
    }

    if (effect.effectMessage) {
      return replacePlaceholders(effect.effectMessage);
    }

    // Default messages based on effect type
    if (effect.effectType === "damage") {
      return `Your ${ability.name} hits ${targetName} for ${effect.value} damage!`;
    }
    if (effect.effectType === "heal") {
      return `You cast ${ability.name} and heal ${effect.value} HP!`;
    }
    if (effect.effectType === "stun") {
      return `${ability.name} stuns ${targetName}!`;
    }

    return `${ability.name} used on ${targetName}!`;
  }, []);

  const fetchTargetHP = useCallback(async (targetID: number) => {
    try {
      const status = await getCombatStatus(targetID);
      return status.hp;
    } catch {
      return null;
    }
  }, []);

  // Fetch equipment at combat start
  // Use a ref for immediate access to equipment (state updates are async)
  const equipmentRef = useRef<readonly EquipmentItem[]>([]);
  const [equipmentState, setEquipmentState] = useState<readonly EquipmentItem[]>([]);

  const fetchEquipment = useCallback(async () => {
    if (characterID > 0) {
      try {
        const equp = await getCharacterEquipment(characterID);
        equipmentRef.current = equp;
        setEquipmentState(equp);
        console.log("[Combat] Equipment loaded:", equp.length, "items");
        if (equp.length > 0) {
          const mainHand = equp.find(e => e.slot === "main_hand" && e.damage_dice_count > 0);
          if (mainHand) {
            console.log("[Combat] Main hand weapon:", mainHand.name, "- damage:", mainHand.damage_dice_count + "d" + mainHand.damage_dice_sides + "+" + mainHand.damage_bonus);
          } else {
            console.log("[Combat] No main hand weapon found");
          }
        }
      } catch (err) {
        console.error("Failed to fetch equipment:", err);
      }
    }
  }, [characterID]);

  // Log equipment when it changes (for debugging)
  useEffect(() => {
    if (equipmentState.length > 0) {
      const mainHand = equipmentState.find(e => e.slot === "main_hand" && e.damage_dice_count > 0);
      if (mainHand) {
        console.log("[Combat] Weapon equipped:", mainHand.name, "dmg:", mainHand.damage_dice_count + "d" + mainHand.damage_dice_sides + "+" + mainHand.damage_bonus);
      }
    }
  }, [equipmentState]);

  const performPlayerAttack = useCallback(
    async (target: CombatTarget) => {
      const dexMod = getDexModifier(characterLevel);
      const { roll, total, isCrit, isFumble } = rollD20(dexMod);
      const targetAC = calculateEnemyAC(target.level ?? 1);

      if (isFumble) {
        addLog("🎲 FUMBLE! Natural 1 — You stumble badly!", "miss");
        return;
      }

      if (total < targetAC && !isCrit) {
        addLog(`🎲 Miss! (d20=${roll} + ${dexMod} DEX = ${total} vs AC ${targetAC})`, "miss");
        return;
      }

      const damage = calculatePlayerDamage(characterStrength, equipmentRef.current);
      const finalDamage = isCrit ? damage * 2 : damage;
      console.log("[Combat] Attack:", target.name, "damage:", damage, "final:", finalDamage, "isCrit:", isCrit, "equipment count:", equipmentRef.current.length);

      let dmgResult: Awaited<ReturnType<typeof applyDamage>>;
      try {
        dmgResult = await applyDamage(target.id, finalDamage, characterID);
      } catch (err) {
        // TASK-012: a zone-policy refusal (409) carries the zone-named
        // server line — surface it and end combat instead of looping
        // against the refusal every tick.
        addLog(`✗ ${err instanceof Error ? err.message : String(err)}`, "error");
        setInCombat(false);
        inCombatRef.current = false;
        if (tickRef.current) {
          clearInterval(tickRef.current);
          tickRef.current = null;
        }
        onCombatEnd();
        return;
      }
      if (dmgResult.messages && dmgResult.messages.length > 0) {
        for (const msg of dmgResult.messages) {
          addLog(msg, "system");
        }
      }
      if (dmgResult.defeated && dmgResult.gold_dropped && dmgResult.gold_dropped > 0) {
        addLog(`💰 ${target.name} drops ${dmgResult.gold_dropped} gold!`, "system");
      }

      const newHP = await fetchTargetHP(target.id);
      if (newHP != null) {
        const updated = targetsRef.current.map((t) =>
          t.id === target.id ? { ...t, hp: newHP } : t
        );
        targetsRef.current = updated;
        setTargets(updated);
      }

      if (isCrit) {
        addLog(`⚔ CRITICAL HIT! ${finalDamage} damage!`, "crit");
      } else {
        addLog(`⚔ You hit ${target.name} for ${finalDamage} damage!`, "hit");
      }
    },
    [characterID, characterLevel, characterStrength, addLog, fetchTargetHP, equipmentRef, onCombatEnd]
  );

  const performPlayerAbility = useCallback(
    async (target: CombatTarget, ability: AbilityData) => {
      const abilityEffects = [...(ability.effects ?? [])].sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
      );

      // Costs: mana and stamina are separate pools (Slap costs STAMINA).
      const manaCost = ability.manaCost ?? 0;
      const staminaCost = ability.staminaCost ?? 0;
      if (manaCost > 0 && playerManaRef.current < manaCost) {
        addLog(`Not enough mana for ${ability.name} (${manaCost} needed).`, "error");
        return;
      }
      if (staminaCost > 0 && playerStaminaRef.current < staminaCost) {
        addLog(`Not enough stamina for ${ability.name} (${staminaCost} needed).`, "error");
        return;
      }

      // Deduct costs via the server combat endpoints, then mirror locally.
      try {
        if (manaCost > 0) {
          const result = await adjustMana(characterID, -manaCost);
          playerManaRef.current = result.mana;
          setPlayerMana(result.mana);
          if (result.maxMana > 0) setPlayerMaxMana(result.maxMana);
        }
        if (staminaCost > 0) {
          const result = await adjustStamina(characterID, -staminaCost);
          playerStaminaRef.current = result.stamina;
          setPlayerStamina(result.stamina);
          if (result.maxStamina > 0) setPlayerMaxStamina(result.maxStamina);
        }
        pushVitals();
      } catch (err) {
        // TASK-009 P1: a failed deduction aborts the ability — never cast
        // for free, and never swallow the error silently.
        addLog(`✗ ${ability.name} aborted — cost deduction failed: ${err instanceof Error ? err.message : String(err)}`, "error");
        return;
      }

      // Cast line first (template messages take priority).
      const firstEffect: EffectData = abilityEffects[0] ?? { effectType: "", target: "enemy", value: 0 };
      const castMsg = formatCombatMessage(ability, firstEffect, target.name);
      if (castMsg) {
        addLog(castMsg, "system");
      }

      // Start the cooldown (ticks remaining).
      const cdTicks = ability.cooldown ?? 0;
      if (cdTicks > 0) {
        const next = { ...cooldownsRef.current, [ability.name]: cdTicks };
        cooldownsRef.current = next;
        setCooldowns(next);
      }

      // Resolve each effect in order: damage / stun / heal.
      let damagedTarget = false;
      for (const effect of abilityEffects) {
        if (effect.effectType === "damage") {
          damagedTarget = true;
          let dmgResult: Awaited<ReturnType<typeof applyDamage>>;
          try {
            dmgResult = await applyDamage(target.id, effect.value, characterID);
          } catch (err) {
            // TASK-012: zone-policy refusals abort the ability (costs are
            // already paid) with the server's zone-named refusal line.
            addLog(`✗ ${ability.name} aborted: ${err instanceof Error ? err.message : String(err)}`, "error");
            setInCombat(false);
            inCombatRef.current = false;
            if (tickRef.current) {
              clearInterval(tickRef.current);
              tickRef.current = null;
            }
            onCombatEnd();
            return;
          }
          for (const msg of dmgResult.messages ?? []) addLog(msg, "system");
          if (dmgResult.defeated && dmgResult.gold_dropped && dmgResult.gold_dropped > 0) {
            addLog(`💰 ${target.name} drops ${dmgResult.gold_dropped} gold!`, "system");
          }
          addLog(`💥 Your ${ability.name} hits ${target.name} for ${effect.value} damage!`, "hit");
        } else if (effect.effectType === "stun") {
          const rounds = effect.value > 0 ? effect.value : (effect.duration ?? 0) > 0 ? (effect.duration ?? 1) : 1;
          const next = {
            ...stunnedRoundsRef.current,
            [target.id]: (stunnedRoundsRef.current[target.id] ?? 0) + rounds,
          };
          stunnedRoundsRef.current = next;
          addLog(`⏳ ${target.name} is stunned for ${rounds} round(s)!`, "system");
          const updated = targetsRef.current.map((t) =>
            t.id === target.id ? { ...t, stunned: true } : t
          );
          targetsRef.current = updated;
          setTargets(updated);
        } else if (effect.effectType === "heal") {
          try {
            const result = await healCharacter(characterID, effect.value);
            playerHPRef.current = result.hp;
            setPlayerHP(result.hp);
            onPlayerHPChange(result.hp);
            addLog(`✨ ${ability.name} heals you for ${effect.value} HP (${result.hp}/${result.maxHp}).`, "heal");
            pushVitals();
          } catch (err) {
            // TASK-009 P1: surface the failure in the combat log — no silent
            // console-only handling (costs were already paid).
            addLog(`✗ ${ability.name} heal failed: ${err instanceof Error ? err.message : String(err)}`, "error");
          }
        }
      }

      if (damagedTarget) {
        const newHP = await fetchTargetHP(target.id);
        if (newHP != null) {
          const updated = targetsRef.current.map((t) =>
            t.id === target.id ? { ...t, hp: newHP } : t
          );
          targetsRef.current = updated;
          setTargets(updated);
        }
      }
    },
    [characterID, addLog, formatCombatMessage, fetchTargetHP, pushVitals, onPlayerHPChange, onCombatEnd]
  );

  const performEnemyTurn = useCallback(async () => {
    const currentTargets = targetsRef.current;
    const aliveTargets = currentTargets.filter((t) => t.hp > 0);
    if (aliveTargets.length === 0) return;

    const target = aliveTargets[0];

    // TASK-008: a stunned enemy loses its turn; the stun ticks down here.
    const stunLeft = stunnedRoundsRef.current[target.id] ?? 0;
    if (stunLeft > 0) {
      const nextStun = { ...stunnedRoundsRef.current };
      const remaining = stunLeft - 1;
      if (remaining > 0) {
        nextStun[target.id] = remaining;
        addLog(`💫 ${target.name} is stunned and cannot act! (${remaining} round(s) left)`, "system");
      } else {
        delete nextStun[target.id];
        addLog(`💫 ${target.name} shakes off the stun.`, "system");
      }
      stunnedRoundsRef.current = nextStun;
      const updated = targetsRef.current.map((t) =>
        t.id === target.id ? { ...t, stunned: remaining > 0 } : t
      );
      targetsRef.current = updated;
      setTargets(updated);
      return;
    }

    const enemyDexMod = Math.floor((target.level ?? 1) / 3);
    const { roll, total, isCrit, isFumble } = rollD20(enemyDexMod);
    const playerAC = calculateEnemyAC(characterLevel);

    if (isFumble) {
      addLog(`🎲 ${target.name} FUMBLES! (rolled 1)`, "miss");
      return;
    }

    if (total < playerAC && !isCrit) {
      addLog(`🎲 ${target.name} misses! (d20=${roll} + ${enemyDexMod} = ${total} vs AC ${playerAC})`, "miss");
      return;
    }

    const damage = calculateEnemyDamage(target.level ?? 1, isCrit);
    const dmgResult = await applyDamage(characterID, damage);

    // TASK-009 P1: the server is authoritative on the player's HP (it may
    // clamp or nullify damage, e.g. immortal characters) — trust its answer
    // and fall back to the local mirror only when it does not return one.
    const newHP = typeof dmgResult.hp === "number"
      ? dmgResult.hp
      : Math.max(0, playerHPRef.current - damage);
    playerHPRef.current = newHP;
    setPlayerHP(newHP);
    onPlayerHPChange(newHP);
    pushVitals();

    if (isCrit) {
      addLog(`⚔ ${target.name} critical hit! ${damage} damage!`, "crit");
    } else {
      addLog(`⚔ ${target.name} hits you for ${damage} damage!`, "hit");
    }

    if (newHP <= 0) {
      addLog("☠ You have been defeated!", "defeat");
      setInCombat(false);
      inCombatRef.current = false;
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
      const healed = await healCharacter(characterID, initialMaxHP);
      playerHPRef.current = healed.hp;
      setPlayerHP(healed.hp);
      onCombatEnd();
    }
  }, [characterID, characterLevel, initialMaxHP, addLog, onCombatEnd, onPlayerHPChange, pushVitals]);

  const processTick = useCallback(async () => {
    if (!inCombatRef.current) return;

    setRound((r) => r + 1);

    // Cooldowns tick down each round (TASK-008).
    const nextCooldowns: Record<string, number> = {};
    for (const [name, cd] of Object.entries(cooldownsRef.current)) {
      if (cd > 1) nextCooldowns[name] = cd - 1;
    }
    cooldownsRef.current = nextCooldowns;
    setCooldowns(nextCooldowns);

    const action = queuedRef.current;
    setQueuedAction(null);

    if (action === "flee") {
      const { success, roll, total } = attemptFlee(characterLevel);
      if (success) {
        addLog(`🏃 Escape successful! (d20=${roll} + ${Math.floor(characterLevel / 2)} = ${total} vs DC 12)`, "flee");
        onFleeResult?.(`🏃 Escape successful! (d20=${roll} + ${Math.floor(characterLevel / 2)} = ${total} vs DC 12)`);
        setInCombat(false);
        inCombatRef.current = false;
        if (tickRef.current) {
          clearInterval(tickRef.current);
          tickRef.current = null;
        }
        onCombatEnd();
        return;
      }
      addLog(`🏃 Escape failed! (d20=${roll} + ${Math.floor(characterLevel / 2)} = ${total} vs DC 12)`, "flee");
      onFleeResult?.(`🏃 Escape failed! (d20=${roll} + ${Math.floor(characterLevel / 2)} = ${total} vs DC 12)`);
    } else if (action === "attack" || action == null) {
      const aliveTargets = targetsRef.current.filter((t) => t.hp > 0);
      if (aliveTargets.length > 0) {
        await performPlayerAttack(aliveTargets[0]);
      }
    } else {
      // TASK-008: resolve the queued ability — costs via the server combat
      // endpoints, its own effects applied to the target, cooldown started.
      const queuedAbility = abilities.find((a) => a.name === action);
      const aliveTargets = targetsRef.current.filter((t) => t.hp > 0);
      if (queuedAbility && queuedAbility.id > 0 && aliveTargets.length > 0) {
        await performPlayerAbility(aliveTargets[0], queuedAbility);
      } else if (aliveTargets.length > 0) {
        await performPlayerAttack(aliveTargets[0]);
      }
    }

    if (!inCombatRef.current) return;

    await performEnemyTurn();

    const remainingAlive = targetsRef.current.filter((t) => t.hp > 0);
    if (remainingAlive.length === 0 && inCombatRef.current) {
      addLog("✦ All targets defeated!", "system");
      setInCombat(false);
      inCombatRef.current = false;
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
      onCombatEnd();
    }
  }, [characterLevel, addLog, onCombatEnd, performPlayerAttack, performEnemyTurn, abilities, performPlayerAbility]);

  const startCombat = useCallback(
    async (newTargets: CombatTarget[]) => {
      const refreshed = await Promise.all(
        newTargets.map(async (t) => {
          try {
            const status = await getCombatStatus(t.id);
            return { ...t, hp: status.hp, maxHp: status.maxHp, level: status.level ?? t.level };
          } catch {
            return t;
          }
        })
      );

      setTargets(refreshed);
      setCombatLog([]);
      setRound(1);
      setQueuedAction(null);
      setInCombat(true);
      inCombatRef.current = true;
      roundRef.current = 1;

      // TASK-008: each fight starts with clean cooldown/stun state and a
      // vitals snapshot so the header matches the combat panel.
      stunnedRoundsRef.current = {};
      cooldownsRef.current = {};
      setCooldowns({});
      pushVitals();

      addLog(`⚔ Combat started with ${refreshed.map((t) => t.name).join(", ")}!`, "system");

      // Fetch equipment for damage calculation - await it before combat starts
      await fetchEquipment();

      if (tickRef.current) clearInterval(tickRef.current);
      tickRef.current = setInterval(() => {
        if (isProcessingRef.current) return;
        isProcessingRef.current = true;
        processTick().catch((err) => console.error("Combat tick failed:", err)).finally(() => {
          isProcessingRef.current = false;
        });
      }, TICK_MS);
    },
    [addLog, processTick, fetchEquipment, pushVitals]
  );

  const queueAction = useCallback(
    (action: string) => {
      if (!inCombatRef.current) return;
      const cd = cooldownsRef.current[action];
      if (cd && cd > 0) {
        addLog(`⏳ ${action} is on cooldown (${cd} round${cd === 1 ? "" : "s"} left).`, "error");
        return;
      }
      setQueuedAction(action);
      addLog(`⏱ Queued: ${action}`, "queue");
    },
    [addLog]
  );

  const exitCombat = useCallback(() => {
    setInCombat(false);
    inCombatRef.current = false;
    setQueuedAction(null);
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    onCombatEnd();
  }, [onCombatEnd]);

  useEffect(() => {
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
      tickRef.current = null;
    };
  }, []);

  return {
    inCombat,
    targets,
    combatLog,
    round,
    queuedAction,
    playerHP,
    playerMana,
    playerMaxMana,
    playerStamina,
    playerMaxStamina,
    cooldowns,
    startCombat,
    queueAction,
    exitCombat,
  };
}
