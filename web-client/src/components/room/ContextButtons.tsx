import { Button } from "../../ui";
import { type ContextAction } from "../../lib/contextActions";

type ContextButtonsProps = {
  readonly actions: readonly ContextAction[];
  readonly onCommand: (command: string) => void;
};

/** Renders the pinned context slot verbs (Look / Flee …) as touch-sized buttons. */
export function ContextButtons({ actions, onCommand }: Readonly<ContextButtonsProps>) {
  if (actions.length === 0) return null;
  return (
    <div role="group" aria-label="Context actions" className="flex flex-wrap gap-1">
      {actions.map((action) => (
        <Button
          key={action.label}
          variant={action.variant}
          size="sm"
          className="min-h-12 px-3"
          onClick={() => onCommand(action.command)}
        >
          {action.label}
        </Button>
      ))}
    </div>
  );
}
