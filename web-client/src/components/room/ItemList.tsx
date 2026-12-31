import { ActionExpand } from "../../ui";
import { itemActions } from "../../lib/entityActions";
import { type RoomItem } from "../../lib/types";

type ItemListProps = {
  readonly items: readonly RoomItem[];
  readonly expandedId: string | null;
  readonly onToggleExpand: (id: string) => void;
  readonly onCommand: (cmd: string) => void;
};

export function ItemList({ items, expandedId, onToggleExpand, onCommand }: Readonly<ItemListProps>) {
  return (
    <div>
      <div className="text-[10px] text-muted mb-1 uppercase tracking-wider">Items</div>
      {items.length ? (
        <div role="group" aria-label="Room items" className="flex gap-2 flex-wrap">
          {items.map((item) => (
            <ActionExpand
              key={item.id}
              isOpen={expandedId === `item-${item.id}`}
              onToggle={() => onToggleExpand(`item-${item.id}`)}
              label={item.name}
              triggerClassName={item.takeable ? "text-success" : "text-muted"}
              actions={itemActions(item, onCommand)}
            />
          ))}
        </div>
      ) : (
        <span className="text-[11px] text-muted italic">None</span>
      )}
    </div>
  );
}
