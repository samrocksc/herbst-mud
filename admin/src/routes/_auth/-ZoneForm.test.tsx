// ZoneForm unit tests — blank-name validation and hydration contract.
// Covers BUG-001's fix contract pattern applied to zones (name required,
// whitespace counts as blank). No network: useZones is mocked at module
// level, matching the abilities.test.tsx mocking pattern.

import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withQuery } from "../../test/wrappers";
import type { Zone } from "../../hooks/useZones";

vi.mock("@tanstack/react-router", async () => {
  const actual = await vi.importActual<
    typeof import("@tanstack/react-router")
  >("@tanstack/react-router");
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    Link: ({
      children,
      className,
    }: {
      children: React.ReactNode;
      className?: string;
    }) => (
      <a className={className}>{children}</a>
    ),
  };
});

vi.mock("../../hooks/useZones", () => ({
  useZones: () => ({
    zones: [],
    isLoading: false,
    createZone: vi.fn(),
    createZoneAsync: vi.fn(),
    updateZone: vi.fn(),
    updateZoneAsync: vi.fn(),
    deleteZone: vi.fn(),
    isCreating: false,
    isUpdating: false,
    isDeleting: false,
  }),
}));

import { ZoneForm } from "./-ZoneForm";

describe("ZoneForm", () => {
  it("blocks save and shows an inline error when the name is blank", async () => {
    withQuery(<ZoneForm title="Create zone" />);
    await userEvent.click(screen.getByTestId("zone-save"));
    expect(screen.getByTestId("zone-form-error")).toHaveTextContent(
      "Name is required.",
    );
  });

  it("treats whitespace-only names as blank (BUG-001 contract)", async () => {
    withQuery(<ZoneForm title="Create zone" />);
    const user = userEvent.setup();
    await user.type(screen.getByTestId("zone-name"), "   ");
    await user.click(screen.getByTestId("zone-save"));
    expect(screen.getByTestId("zone-form-error")).toHaveTextContent(
      "Name is required.",
    );
  });

  it("hydrates fields from an existing zone and locks the slug", () => {
    const zone: Zone = {
      id: "chefs_guild",
      world_id: "1",
      name: "The Pizza Chefs Guild",
      description: "",
      min_level: 3,
      combat_policy: "no_combat",
      required_faction: 7,
      color: "#f9c6d0",
    };
    withQuery(<ZoneForm title="Edit zone" zone={zone} />);
    expect(screen.getByTestId("zone-name")).toHaveValue(
      "The Pizza Chefs Guild",
    );
    expect(screen.getByTestId("zone-slug")).toHaveValue("chefs_guild");
    expect(screen.getByTestId("zone-slug")).toBeDisabled();
  });
});
