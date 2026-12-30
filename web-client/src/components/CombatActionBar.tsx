import type { CharacterSkill } from "../lib/types";

// SkillMeta carries per-ability chip data (costs, cooldown) keyed by name.
// TASK-008 (item 4).
export type SkillMeta = {
  readonly name: string;
  readonly manaCost?: number;
  readonly staminaCost?: number;
  readonly cooldown?: number;
};

type Props = {
  readonly skills: readonly CharacterSkill[];
  readonly skillMeta: readonly SkillMeta[];
  readonly cooldowns: Readonly<Record<string, number>>;
  readonly playerMana: number;
  readonly playerStamina: number;
  readonly potionCount: number;
  readonly onSkill: (slot: number) => void;
  readonly onPotion: () => void;
  readonly onFlee: () => void;
  readonly queuedAction: string | null;
};

function costLabel(meta: SkillMeta | undefined): string {
  if (!meta) return "";
  if ((meta.manaCost ?? 0) > 0) return `${meta.manaCost} MA`;
  if ((meta.staminaCost ?? 0) > 0) return `${meta.staminaCost} ST`;
  return "";
}

function ActionButton({
  slot,
  label,
  onClick,
  isQueued,
  disabled = false,
  costText = "",
  cooldown = 0,
  title,
  variant = "primary",
}: {
  slot: string;
  label: string;
  onClick: () => void;
  isQueued: boolean;
  disabled?: boolean;
  costText?: string;
  cooldown?: number;
  title?: string;
  variant?: "primary" | "success" | "danger";
}) {
  const variantClass =
    variant === "danger"
      ? "border-danger text-danger"
      : variant === "success"
        ? "border-success text-success"
        : "border-accent text-accent";
  const enabledBg =
    variant === "danger"
      ? "bg-danger/10 hover:bg-danger/20"
      : variant === "success"
        ? "bg-success/10 hover:bg-success/20"
        : "bg-accent/10 hover:bg-accent/20";

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`relative flex flex-col items-center justify-center w-16 h-16 rounded-lg border transition-all ${variantClass} ${enabledBg} active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 ${
        isQueued ? "ring-2 ring-accent ring-offset-1 ring-offset-background" : ""
      }`}
    >
      <span className="text-lg font-bold">{slot}</span>
      <span className="text-[10px] truncate w-full px-1 text-center">{label}</span>
      {costText ? <span className="text-[9px] leading-none text-muted">{costText}</span> : null}
      {cooldown > 0 ? (
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center">
          {cooldown}
        </span>
      ) : null}
    </button>
  );
}

export default function CombatActionBar({
  skills,
  skillMeta,
  cooldowns,
  playerMana,
  playerStamina,
  potionCount,
  onSkill,
  onPotion,
  onFlee,
  queuedAction,
}: Props) {
  const skillSlots = [1, 2, 3, 4];

  return (
    <div className="shrink-0 bg-surface border-t border-border px-3 py-3">
      <div className="flex gap-3 justify-center">
        {skillSlots.map((slot) => {
          const sk = skills.find((s) => s.slot === slot);
          const name = sk?.name ?? null;
          const meta = name ? skillMeta.find((m) => m.name === name) : undefined;
          const cd = name ? cooldowns[name] ?? 0 : 0;
          const manaCost = meta?.manaCost ?? 0;
          const staminaCost = meta?.staminaCost ?? 0;
          // TASK-008 (item 4): chips are disabled while cooling down,
          // unaffordable, or when the slot is empty; the cooldown badge
          // counts down each round.
          const disabled =
            !name ||
            cd > 0 ||
            (manaCost > 0 && playerMana < manaCost) ||
            (staminaCost > 0 && playerStamina < staminaCost);
          const costs = [
            manaCost > 0 ? `${manaCost} mana` : "",
            staminaCost > 0 ? `${staminaCost} stamina` : "",
          ].filter(Boolean).join(" · ");
          const title = !name
            ? "Empty slot"
            : cd > 0
              ? `${name} — cooling down (${cd})`
              : costs || name;
          return (
            <ActionButton
              key={slot}
              slot={String(slot)}
              label={name ?? "—"}
              onClick={() => onSkill(slot)}
              isQueued={!!name && queuedAction === name}
              disabled={disabled}
              costText={costLabel(meta)}
              cooldown={cd}
              title={title}
            />
          );
        })}
        <ActionButton
          slot="5"
          label={`Potion${potionCount > 0 ? ` (${potionCount})` : ""}`}
          onClick={onPotion}
          isQueued={queuedAction === "use potion"}
          variant="success"
        />
        <ActionButton
          slot="F"
          label="Flee"
          onClick={onFlee}
          isQueued={queuedAction === "flee"}
          variant="danger"
        />
      </div>
    </div>
  );
}
