/* eslint-disable functional/no-mixed-types */
import { useState, useEffect } from "react";
import { Modal } from "../Modal";
import { Button } from "../Button";
import { FormField } from "../fields/FormField";
import { TextareaField } from "../fields/TextareaField";
import type { Room } from "./types";

type NewRoomModalProps = Readonly<{
  open: boolean;
  parentRoom: Room | null;
  direction: string | null;
  /** TASK-018: set when the toolbar "+" runs inside an enclosure drill-in. */
  insideEnclosure?: Room | null;
  onConfirm: (input: { name: string; description: string }) => void;
  onCancel: () => void;
  isLoading?: boolean;
}>;

export function NewRoomModal({
  open,
  parentRoom,
  direction,
  insideEnclosure = null,
  onConfirm,
  onCancel,
  isLoading,
}: NewRoomModalProps) {
  const [name, setName] = useState("New Room");
  const [description, setDescription] = useState("");

  useEffect(() => {
    // Reset on every open so the hoisted toolbar instance (parentRoom null)
    // starts fresh instead of carrying stale values between uses.
    if (open) {
      setName("New Room");
      setDescription(parentRoom?.description ?? "");
    }
  }, [open, parentRoom]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onConfirm({ name: name.trim(), description: description.trim() });
  };

  const title = direction
    ? `Add Room to the ${direction}`
    : insideEnclosure
      ? `Add Room inside ${insideEnclosure.name}`
      : "Add Room";

  return (
    <Modal isOpen={open} onClose={onCancel} title={title}>
      <form onSubmit={handleSubmit} className="space-y-3">
        {insideEnclosure && (
          <p className="text-xs text-text-muted" data-testid="new-room-parent-hint">
            {"Created inside "}
            <strong>{insideEnclosure.name}</strong>
            {" — the new room's parent_room_id is pre-selected to this enclosure entry."}
          </p>
        )}
        <FormField label="Name" value={name} onChange={setName} required autoFocus />
        <TextareaField
          label="Description"
          value={description}
          onChange={setDescription}
          rows={3}
        />
        <div className="flex gap-2 justify-end">
          <Button
            variant="secondary"
            onClick={onCancel}
            type="button"
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={isLoading || !name.trim()}
          >
            {isLoading ? "Creating..." : "Create"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
