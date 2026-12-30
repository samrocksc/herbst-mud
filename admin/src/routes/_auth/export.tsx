/* eslint-disable functional/no-throw-statements, functional/immutable-data */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { Button } from "../../components/Button";

export const Route = createFileRoute("/_auth/export")({
  component: ExportPage,
});

type ExportData = Readonly<{
  version: string
  exported_at: string
  world?: Readonly<{ id?: unknown; name?: string }>
  rooms?: readonly unknown[]
  npcs?: readonly unknown[]
  skills?: readonly unknown[]
  zones?: readonly unknown[]
  equipment?: readonly unknown[]
  items?: readonly unknown[]
}>

// Guard every consumer: export payloads vary by version; never trust a key's presence.
const countOf = (list: readonly unknown[] | undefined): number => list?.length ?? 0;

type WorldInfo = Readonly<{
  id: string
  name: string
  description: string
  status: string
  contentPath: string
}>

function ExportPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("success");
  const [exportPreview, setExportPreview] = useState<ExportData | null>(null);
  const [showImportConfirm, setShowImportConfirm] = useState(false);
  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  const [importData, setImportData] = useState<ExportData | null>(null);
  const [availableWorlds, setAvailableWorlds] = useState<WorldInfo[]>([]);
  const [selectedWorldId, setSelectedWorldId] = useState<string>("default");
  const [importNewWorldName, setImportNewWorldName] = useState("");
  const [importNewWorldTitle, setImportNewWorldTitle] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch available worlds on mount
  const fetchWorlds = async () => {
    try {
      const response = await fetch(`${window.location.origin}/admin/export/worlds`);
      if (response.ok) {
        const data = await response.json();
        setAvailableWorlds(data.worlds || []);
        setSelectedWorldId(String(data.worlds?.[0]?.id ?? "default"));
      }
    } catch (err) {
      console.error("Failed to fetch worlds:", err);
    }
  };

  useEffect(() => {
    fetchWorlds();
  }, []);

  const handleExport = async () => {
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${window.location.origin}/admin/export/worlds`);
      if (!response.ok) {
        throw new Error("Failed to fetch world list: " + response.statusText);
      }

      const worldsData = await response.json();
      const selectedWorld = worldsData.worlds?.find((w: WorldInfo) => String(w.id) === selectedWorldId);

      if (!selectedWorld) {
        throw new Error(`World not found: ${selectedWorldId}`);
      }

      // Export the selected world
      const exportResponse = await fetch(`${window.location.origin}/admin/export?world_id=${encodeURIComponent(String(selectedWorld.id))}`);
      if (!exportResponse.ok) {
        throw new Error("Export failed: " + exportResponse.statusText);
      }

      const data: ExportData = await exportResponse.json();
      setExportPreview(data);

      // Create and download JSON file
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `herbst-mud-export-${selectedWorld.id}-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setMessage(`Exported ${countOf(data.rooms)} rooms, ${countOf(data.npcs)} NPCs, ${countOf(data.skills)} skills from world: ${selectedWorld.name}`);
      setMessageType("success");
    } catch (err) {
      setMessage("Export failed: " + (err instanceof Error ? err.message : "Unknown error"));
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setMessage("");

    try {
      const text = await file.text();
      const data: ExportData = JSON.parse(text);

      // Validate the file
      const response = await fetch(`${window.location.origin}/admin/import/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text
      });

      const validation = await response.json();

      if (!validation.is_valid) {
        setMessage("Validation failed: " + (validation.errors ?? ["unknown validation error"]).join(", "));
        setMessageType("error");
        return;
      }

      setImportData(data);
      setImportNewWorldName(data.world?.name ?? "");
      setImportNewWorldTitle(data.world?.title ?? "");
      setShowImportConfirm(true);
      setMessage(`File validated: ${validation.rooms} rooms, ${validation.npcs} NPCs, ${validation.skills} skills`);
      setMessageType("success");
    } catch (err) {
      setMessage("Failed to parse file: " + (err instanceof Error ? err.message : "Invalid JSON"));
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!importData) return;
    const importName = importNewWorldName.trim();
    if (!importName) {
      setMessage("Import name is required");
      setMessageType("error");
      return;
    }
    const importTitle = importNewWorldTitle.trim();

    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${window.location.origin}/admin/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          snapshot: importData,
          new_world_name: importName,
          ...(importTitle ? { new_world_title: importTitle } : {}),
        }),
      });

      if (!response.ok) {
        throw new Error("Import failed: " + response.statusText);
      }

      const result = await response.json();
      const res = (result?.result ?? {}) as { world_id?: number; rooms?: number; npcs?: number };
      setMessage(
        `Imported as "${importName}" (world id ${res.world_id ?? "?"}): ` +
        `${res.rooms ?? "?"} rooms, ${res.npcs ?? "?"} NPCs`,
      );
      setMessageType("success");
      setShowImportConfirm(false);
      setImportData(null);
      setImportNewWorldName("");
      setImportNewWorldTitle("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      setMessage("Import failed: " + (err instanceof Error ? err.message : "Unknown error"));
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleWipe = async () => {
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${window.location.origin}/admin/wipe/full`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}) // Full wipe uses POST body
      });

      if (!response.ok) {
        throw new Error("Wipe failed: " + response.statusText);
      }

      const result = await response.json();
      setMessage(`Wiped ${result.npcs_wiped} NPCs, ${result.rooms_wiped} rooms. Reinitialized: ${(result.reinitialized ?? []).join(", ")}`);
      setMessageType("success");
      setShowWipeConfirm(false);
    } catch (err) {
      setMessage("Wipe failed: " + (err instanceof Error ? err.message : "Unknown error"));
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("userId");
    localStorage.removeItem("email");
    localStorage.removeItem("isAdmin");
    navigate({ to: "/login" });
  };

  return (
    <div className="min-h-screen bg-surface text-text p-8">
      <div className="max-w-[1200px] mx-auto">
        <div className="flex justify-between items-center mb-8 border-b border-border pb-4">
          <div className="flex items-center gap-4">
            <Button
              onClick={() => navigate({ to: "/dashboard" })}
              variant="secondary"
              size="sm"
            >
              ← Back
            </Button>
            <h1 className="text-primary">Game Export / Import</h1>
          </div>
          <Button onClick={handleLogout} variant="danger">
            Logout
          </Button>
        </div>

        {message && (
          <div className={`rounded-lg p-4 mb-6 ${messageType === "success" ? "bg-green-900/30 border border-green-600" : "bg-red-900/30 border border-red-600"}`}>
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Export Section */}
          <div className="bg-surface-muted rounded-lg p-6 border border-border">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <span>💾</span>
              Export Game World
            </h2>

            <div className="mb-4">
              <label className="block text-sm font-medium text-text-muted mb-2">
                Select World to Export
              </label>
              <select
                value={selectedWorldId}
                onChange={(e) => setSelectedWorldId(e.target.value)}
                className="w-full p-3 bg-surface border border-border rounded focus:ring-2 focus:ring-primary focus:border-transparent"
                disabled={loading || availableWorlds.length === 0}
              >
                {availableWorlds.length === 0 ? (
                  <option>Loading worlds...</option>
                ) : (
                  availableWorlds.map((world) => (
                    <option key={world.id} value={world.id}>
                      {world.name} ({world.id}) - {world.description}
                    </option>
                  ))
                )}
              </select>
              {availableWorlds.length > 0 && (
                <p className="text-xs text-text-muted mt-1">
                  Available worlds: {availableWorlds.length} | Default: {availableWorlds.find(w => w.id === selectedWorldId)?.id}
                </p>
              )}
            </div>

            <p className="text-text-muted mb-4">
              Export all game data including rooms, NPCs, skills, and items.
              Player accounts and player characters are excluded.
            </p>

            <div className="space-y-2 mb-6 text-sm text-text-muted">
              <div>• Rooms, exits, and descriptions</div>
              <div>• NPC stats and locations (isNPC=true only)</div>
              <div>• Skills and abilities</div>
              <div>• Items in rooms and on NPCs</div>
            </div>

            <Button
              onClick={handleExport}
              disabled={loading}
              variant="primary"
              size="sm"
            >
              {loading ? "Exporting..." : "📥 Export to JSON"}
            </Button>

            {exportPreview && (
              <div className="mt-4 p-4 bg-surface rounded border border-border">
                <h3 className="font-bold mb-2">Last Export Preview:</h3>
                <div className="text-sm text-text-muted space-y-1">
                  <div>Version: {exportPreview.version}</div>
                  <div>Exported: {new Date(exportPreview.exported_at).toLocaleString()}</div>
                  <div>Rooms: {countOf(exportPreview.rooms)}</div>
                  <div>NPCs: {countOf(exportPreview.npcs)}</div>
                  <div>Skills: {countOf(exportPreview.skills)}</div>
                  <div>Zones: {countOf(exportPreview.zones)}</div>
                  <div>Items/Equipment: {countOf(exportPreview.items)} / {countOf(exportPreview.equipment)}</div>
                </div>
              </div>
            )}
          </div>

          {/* Import Section */}
          <div className="bg-surface-muted rounded-lg p-6 border border-border">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <span>📂</span>
              Import Game World
            </h2>

            <p className="text-text-muted mb-4">
              Import a previously exported game world. Creates a new copy (fresh world id); existing data is untouched.
              new data will be created. Player data is never imported.
            </p>

            <div className="space-y-2 mb-6 text-sm text-text-muted">
              <div>• Validates JSON structure before import</div>
              <div>• Updates existing rooms/NPCs by name</div>
              <div>• Creates new entries for unknown data</div>
              <div>• Preserves player accounts and characters</div>
            </div>

            <input
              type="file"
              accept=".json"
              ref={fileInputRef}
              onChange={handleFileSelect}
              className="hidden"
            />

            {!showImportConfirm ? (
              <Button
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
                variant="primary"
                size="sm"
              >
                {loading ? "Validating..." : "📤 Select JSON File"}
              </Button>
            ) : (
              <div className="space-y-3">
                <div className="p-4 bg-yellow-900/30 border border-yellow-600 rounded">
                  <p className="font-bold text-yellow-400">⚠️ Confirm Import</p>
                  <p className="text-sm text-text-muted mt-1">
                    This will modify your game world data. Make sure you have a backup!
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium">Name (required)</label>
                  <input
                    type="text"
                    value={importNewWorldName}
                    onChange={(e) => setImportNewWorldName(e.target.value)}
                    className="w-full p-2 bg-surface border border-border rounded text-base"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium">Title (optional)</label>
                  <input
                    type="text"
                    value={importNewWorldTitle}
                    onChange={(e) => setImportNewWorldTitle(e.target.value)}
                    className="w-full p-2 bg-surface border border-border rounded text-base"
                  />
                </div>
                <div className="flex gap-3">
                  <Button
                    onClick={handleImport}
                    disabled={loading}
                    variant="danger"
                    fullWidth
                  >
                    {loading ? "Importing..." : "✓ Confirm Import"}
                  </Button>
                  <Button
                    onClick={() => {
                      setShowImportConfirm(false);
                      setImportData(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    variant="secondary"
                    fullWidth
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Wipe & Reload Section */}
          <div className="bg-red-900/20 rounded-lg p-6 border border-red-800 md:col-span-2">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-red-400">
              <span>⚠️</span>
              Danger Zone: Wipe & Reload
            </h2>

            <p className="text-text-muted mb-4">
              <strong>WARNING:</strong> This will delete ALL game data (NPCs, rooms, items, skills, abilities)
              and reinitialize with fresh default data. Player accounts and characters are preserved.
            </p>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 text-sm text-text-muted">
              <div className="flex items-center gap-2">
                <span className="text-red-500">✗</span> NPCs deleted
              </div>
              <div className="flex items-center gap-2">
                <span className="text-red-500">✗</span> Rooms cleared
              </div>
              <div className="flex items-center gap-2">
                <span className="text-red-500">✗</span> Items wiped
              </div>
              <div className="flex items-center gap-2">
                <span className="text-red-500">✗</span> Skills reset
              </div>
              <div className="flex items-center gap-2">
                <span className="text-green-500">✓</span> Users preserved
              </div>
              <div className="flex items-center gap-2">
                <span className="text-green-500">✓</span> Players kept
              </div>
              <div className="flex items-center gap-2">
                <span className="text-green-500">✓</span> Defaults reloaded
              </div>
            </div>

            {!showWipeConfirm ? (
              <Button
                onClick={() => setShowWipeConfirm(true)}
                disabled={loading}
                variant="danger"
                fullWidth
              >
                🗑️ Wipe & Reload Game World
              </Button>
            ) : (
              <div className="space-y-3">
                <div className="p-4 bg-red-900/50 border border-red-600 rounded">
                  <p className="font-bold text-red-400 text-lg">☠️ FINAL WARNING</p>
                  <p className="text-text-muted mt-2">
                    This action is <strong>IRREVERSIBLE</strong>. All game data will be lost.
                  </p>
                  <p className="text-sm text-text-muted mt-1">
                    Consider exporting your current game world before wiping!
                  </p>
                </div>
                <div className="flex gap-3">
                  <Button
                    onClick={handleWipe}
                    disabled={loading}
                    variant="danger"
                    fullWidth
                  >
                    {loading ? "Wiping..." : "☠️ YES - WIPE EVERYTHING"}
                  </Button>
                  <Button
                    onClick={() => setShowWipeConfirm(false)}
                    variant="secondary"
                    fullWidth
                  >
                    Cancel - Keep My Data
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* JSON Format Documentation */}
        <div className="mt-8 bg-surface-muted rounded-lg p-6 border border-border">
          <h2 className="text-xl font-bold mb-4">Export Format Documentation</h2>
          <pre className="bg-surface p-4 rounded overflow-x-auto text-xs text-text-muted">
{`{
  "version": "1.0",
  "exported_at": "2026-04-05T14:30:00Z",
  "rooms": [
    {
      "id": 1,
      "name": "Town Square",
      "description": "The center of town...",
      "is_starting": true,
      "exits": [
        { "direction": "north", "target_room_id": 2 },
        { "direction": "south", "target_room_id": 3 }
      ]
    }
  ],
  "npcs": [
    {
      "id": 10,
      "name": "Aragorn",
      "current_room_id": 5,
      "race": "human",
      "class": "warrior",
      "level": 10,
      "hitpoints": 100,
      "max_hitpoints": 100,
      "stamina": 50,
      "max_stamina": 50,
      "mana": 30,
      "max_mana": 30,
      "strength": 15,
      "dexterity": 12,
      "constitution": 14,
      "intelligence": 10,
      "wisdom": 11,
      "npc_skill_id": "druid_heal",
      "is_immortal": false
    }
  ],
  "skills": [...],
  "items": []
}`}
          </pre>
        </div>
      </div>
    </div>
  );
}
