// PortalExitRow tests — ADR-0009 presentation contract: portal exits render
// as "🏠 Enter …" and are separated from compass exits; unlinked portals
// surface a pending row instead of silently vanishing (delete-refusal UX).

import { describe, it, expect } from "vitest";
import { screen, render } from "@testing-library/react";
import {
  exitsToCompass,
  exitsToPortals,
  isLinked,
  PortalExitRowList,
  portalLabel,
} from "./PortalExitRow";

const compassExit = { direction: "east", to_room: { name: "Eastway" } };
const portal = {
  id: 7,
  is_portal: true,
  enclosure_id: 42,
  enclosure_name: "The Haunted House",
  to_room: { name: "Foyer" },
};

describe("exitsToCompass / exitsToPortals (pure)", () => {
  const exits = [compassExit, portal, { enclosure_id: 43, to_room: null }];

  it("splits portal rows out of the compass list", () => {
    expect(exitsToCompass(exits)).toEqual([compassExit]);
    expect(exitsToPortals(exits)).toHaveLength(2);
  });

  it("requires is_portal or enclosure_id to classify as portal", () => {
    expect(exitsToPortals([{ direction: "north" }])).toHaveLength(0);
    expect(exitsToPortals([{ is_portal: true }])).toHaveLength(1);
  });

  it("isLinked only when there is a destination room", () => {
    expect(isLinked(portal)).toBe(true);
    expect(isLinked({ enclosure_id: 99, to_room: null })).toBe(false);
  });

  it("labels with the enclosure name, then id fallback", () => {
    expect(portalLabel(portal)).toBe("Enter The Haunted House");
    expect(portalLabel({ enclosure_id: 42 })).toBe("Enter #42");
    expect(portalLabel({ enclosure_id: undefined })).toBe("Enter #?");
    expect(portalLabel({ enclosure_id: 9 }, "Fallback Name")).toBe(
      "Enter Fallback Name",
    );
  });
});

describe("PortalExitRowList", () => {
  it("renders portals as Enter rows, not compass directions", () => {
    render(<PortalExitRowList exits={[portal]} />);
    expect(screen.getByTestId("portal-row")).toHaveTextContent(
      "Enter The Haunted House",
    );
    expect(screen.getByTestId("portal-row")).toHaveTextContent("Foyer");
  });

  it("shows a pending row for an unlinked portal (no silent disappearance)", () => {
    render(
      <PortalExitRowList exits={[{ enclosure_id: 43, to_room: null }]} />,
    );
    expect(screen.getByTestId("portal-unlinked")).toHaveTextContent(
      "not connected yet",
    );
  });
});
