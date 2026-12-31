/**
 * TASK-029: useIsDesktopViewport pins the Tailwind `lg` breakpoint semantics
 * the map builder's mobile-first room editing depends on: ≥1024px desktop,
 * below it mobile, live re-evaluation on change, an unsubscribe on unmount,
 * and the safe desktop default when no media-query implementation exists.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useIsDesktopViewport } from "./useIsDesktopViewport";

type ChangeListener = (event: { matches: boolean }) => void;

// Snapshot the pristine matchMedia implementation once, before any stub
// lands, so every afterEach restores exactly what jsdom provides.
const realMatchMedia = window.matchMedia;

function stubMatchMedia(initialMatches: boolean) {
  const listeners = new Set<ChangeListener>();
  const mql = {
    matches: initialMatches,
    addEventListener: vi.fn((_type: "change", listener: ChangeListener) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: "change", listener: ChangeListener) => {
      listeners.delete(listener);
    }),
    fire(next: boolean) {
      mql.matches = next;
      for (const listener of [...listeners]) listener({ matches: next });
    },
  };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: () => mql as unknown as MediaQueryList,
  });
  return mql;
}

describe("useIsDesktopViewport — the lg breakpoint (TASK-029)", () => {
  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: realMatchMedia,
    });
  });

  it("reports desktop at ≥1024px", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useIsDesktopViewport());
    expect(result.current).toBe(true);
  });

  it("reports mobile below 1024px", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useIsDesktopViewport());
    expect(result.current).toBe(false);
  });

  it("live-tracks crossing the breakpoint in either direction", () => {
    const mql = stubMatchMedia(true);
    const { result } = renderHook(() => useIsDesktopViewport());
    act(() => mql.fire(false));
    expect(result.current).toBe(false);
    act(() => mql.fire(true));
    expect(result.current).toBe(true);
  });

  it("unsubscribes from the media query on unmount", () => {
    const mql = stubMatchMedia(false);
    const { unmount } = renderHook(() => useIsDesktopViewport());
    expect(mql.addEventListener).toHaveBeenCalledTimes(1);
    unmount();
    expect(mql.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("falls back to desktop when no media-query implementation exists", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const { result } = renderHook(() => useIsDesktopViewport());
    expect(result.current).toBe(true);
  });
});
