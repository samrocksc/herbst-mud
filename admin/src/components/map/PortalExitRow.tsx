// PortalExitRow — renders portal exits (ADR-0009) as a distinct row in the
// room detail panel: "🏠 Enter <Enclosure>" instead of a compass direction.
// Purely presentational + pure helpers; integration into RoomDetailPanel
// (existing file) is a merge patch list item for Don's TS sweep — the panel
// filters its exits list through exitsToCompass/exitsToPortals.

export type PortalExit = Readonly<{
  id?: number;
  is_portal?: boolean;
  enclosure_id?: number | null;
  enclosure_name?: string | null;
  to_room?: { readonly name?: string } | null;
  direction?: string;
}>;

/** True exits (both endpoints exist and lead somewhere). */
export function isLinked(e: PortalExit): boolean {
  return e.to_room != null;
}

/** Portal rows for the panel: is_portal must be set; enclosure name optional. */
export function exitsToPortals<Exit extends PortalExit>(
  exits: ReadonlyArray<Exit>,
): ReadonlyArray<Exit> {
  return exits.filter((e) => e.is_portal === true || e.enclosure_id != null);
}

/** Compass exits: everything except portal rows. */
export function exitsToCompass<Exit extends PortalExit>(
  exits: ReadonlyArray<Exit>,
): ReadonlyArray<Exit> {
  return exits.filter(
    (e) => !(e.is_portal === true || e.enclosure_id != null),
  );
}

export function portalLabel(
  e: PortalExit,
  enclosingName: string | null = null,
): string {
  return `Enter ${e.enclosure_name ?? enclosingName ?? `#${e.enclosure_id ?? "?"}`}`;
}

export function PortalExitRow({
  exit,
  enclosingName,
}: {
  exit: PortalExit;
  enclosingName?: string | null;
}): React.ReactNode {
  if (!isLinked(exit)) {
    return (
      <li className="text-sm text-text-muted" data-testid="portal-unlinked">
        {portalLabel(exit, enclosingName)} — not connected yet
      </li>
    );
  }
  return (
    <li className="flex items-center gap-2 text-sm" data-testid="portal-row">
      <span aria-hidden>🏠</span>
      <span className="font-medium">{portalLabel(exit, enclosingName)}</span>
      {exit.to_room?.name ? (
        <span className="text-text-muted">→ {exit.to_room.name}</span>
      ) : null}
    </li>
  );
}

export function PortalExitRowList({
  exits,
  enclosingName,
}: {
  exits: ReadonlyArray<PortalExit>;
  enclosingName?: string | null;
}): React.ReactNode {
  return (
    <ul className="m-0 list-none p-0" data-testid="portal-exit-list">
      {exits.map((e, i) => (
        <PortalExitRow
          key={e.id ?? `${e.enclosure_id ?? "?"}-${i}`}
          exit={e}
          enclosingName={enclosingName}
        />
      ))}
    </ul>
  );
}
