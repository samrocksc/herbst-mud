// ZoneForm — shared create/edit form for /zones/new and /zones/:id/edit.
// Design: docs/design/zones-page-ui.md. Full page, no modal (Sam's standing
// UX rule). Fields only: name, slug/id, description, min_level, combat_policy,
// required_faction, color. Zone membership is managed on the map, not here.

import { useState } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useZones } from "../../hooks/useZones";
import type { Zone } from "../../hooks/useZones";

type ZoneFormProps = Readonly<{
  zone?: Zone;
  title: string;
}>;

type ZoneFormState = Readonly<{
  id: string;
  name: string;
  description: string;
  min_level: string;
  combat_policy: string;
  required_faction: string;
  color: string;
}>;

const COMBAT_POLICIES = ["free", "no_combat", "practice"] as const;

function zoneToForm(zone?: Zone): ZoneFormState {
  const id = zone?.id ?? "";
  return {
    id,
    name: zone?.name ?? "",
    description: zone?.description ?? "",
    min_level: String(zone?.min_level ?? 0),
    combat_policy: zone?.combat_policy ?? "free",
    required_faction:
      zone?.required_faction == null ? "" : String(zone.required_faction),
    color: zone?.color ?? "",
  };
}

const inputClass =
  "w-full px-3 py-2 bg-surface-muted border border-border rounded text-sm " +
  "focus:outline-none focus:border-primary";
const labelClass = "block mb-1 text-sm font-medium text-text";

function Field(props: Readonly<{ label: string; hint?: string; children: ReactNode }>) {
  return (
    <label className="block mb-4">
      <span className={labelClass}>{props.label}</span>
      {props.children}
      {props.hint ? (
        <span className="mt-1 block text-xs text-text-muted">{props.hint}</span>
      ) : null}
    </label>
  );
}

export function ZoneForm({ zone, title }: ZoneFormProps) {
  const navigate = useNavigate();
  const { createZoneAsync, updateZoneAsync, isCreating, isUpdating } = useZones();
  const [form, setForm] = useState<ZoneFormState>(() => zoneToForm(zone));
  const [error, setError] = useState<string | null>(null);

  const set =
    (key: keyof ZoneFormState) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const dirty =
    !zone || JSON.stringify(zoneToForm(zone)) !== JSON.stringify(form);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setError("Name is required.");
      return;
    }
    const minLevel = Number.parseInt(form.min_level, 10) || 0;
    const faction = form.required_faction.trim();
    const base = {
      name,
      description: form.description.trim(),
      min_level: minLevel,
      combat_policy: form.combat_policy,
      required_faction: faction === "" ? null : Number.parseInt(faction, 10),
      color: form.color.trim(),
    } as const;
    try {
      if (zone) {
        await updateZoneAsync({ id: zone.id, update: base });
      } else {
        await createZoneAsync({ ...base, id: form.id.trim() });
      }
      void navigate({ to: "/zones" });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const busy = isCreating || isUpdating;

  return (
    <section className="bg-surface border border-border rounded p-4 sm:p-6">
      <h2 className="m-0 mb-4 text-lg font-bold">{title}</h2>
      <form onSubmit={(e) => void onSubmit(e)} data-testid="zone-form">
        <Field label="Name" hint="Required.">
          <input
            className={inputClass}
            value={form.name}
            onChange={set("name")}
            data-testid="zone-name"
          />
        </Field>
        <Field
          label="Slug"
          hint="Unique id per world (e.g. denriques_pizzeria). Can't change after creation."
        >
          <input
            className={inputClass}
            value={form.id}
            onChange={set("id")}
            disabled={!!zone}
            data-testid="zone-slug"
          />
        </Field>
        <Field label="Description">
          <textarea
            className={inputClass}
            rows={3}
            value={form.description}
            onChange={set("description")}
          />
        </Field>
        <Field label="Minimum level" hint="Players below this level are refused entry.">
          <input
            className={inputClass}
            type="number"
            min={0}
            value={form.min_level}
            onChange={set("min_level")}
          />
        </Field>
        <Field label="Combat policy">
          <select
            className={inputClass}
            value={form.combat_policy}
            onChange={set("combat_policy")}
          >
            {COMBAT_POLICIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Required faction"
          hint="Faction id required to enter; empty = no gate."
        >
          <input
            className={inputClass}
            type="number"
            value={form.required_faction}
            onChange={set("required_faction")}
          />
        </Field>
        <Field label="Highlight color" hint="CSS color used by the map legend/canvas.">
          <input
            className={inputClass}
            value={form.color}
            placeholder="e.g. #f9c6d0"
            onChange={set("color")}
          />
        </Field>

        {error ? (
          <p className="mb-4 text-sm text-red-600" data-testid="zone-form-error">
            {error}
          </p>
        ) : null}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium disabled:opacity-50"
            disabled={busy}
            data-testid="zone-save"
          >
            {busy ? "Saving…" : zone ? "Update zone" : "Create zone"}
          </button>
          <Link
            to={zone ? "/zones/$zoneId/edit" : "/zones"}
            params={zone ? { zoneId: zone.id } : undefined}
            className="px-4 py-2 rounded-lg border border-border text-sm"
          >
            Back
          </Link>
          {dirty && !zone ? (
            <span className="text-xs text-text-muted">New zone</span>
          ) : null}
        </div>
      </form>
    </section>
  );
}
