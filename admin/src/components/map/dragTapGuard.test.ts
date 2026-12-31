/**
 * TASK-029 drag-vs-tap guard: React Flow still fires onNodeClick after a
 * finished node drag whenever the pointer-up lands on the node, so the click
 * path (selection / with the mobile-first breakpoint dispatch, navigation)
 * would re-run for what the user experienced as a drag. These tests pin the
 * guard's contract: pointer movement wins over taps, reading consumes the
 * flag, and the drag-end macrotask reset never clobbers the post-drag click.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { createDragTapGuard } from "./dragTapGuard";

describe("dragTapGuard — drag-vs-tap suppression (TASK-029)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a movementless tap never suppresses the click", () => {
    const guard = createDragTapGuard();
    expect(guard.consumeDragClick()).toBe(false);
  });

  it("movement during the drag suppresses the click that follows", () => {
    const guard = createDragTapGuard();
    guard.noteDragStart();
    guard.noteDragMove();
    expect(guard.consumeDragClick()).toBe(true);
  });

  it("reading the flag consumes it, so the next genuine tap passes", () => {
    const guard = createDragTapGuard();
    guard.noteDragStart();
    guard.noteDragMove();
    expect(guard.consumeDragClick()).toBe(true);
    expect(guard.consumeDragClick()).toBe(false);
  });

  it("the post-drag click is seen before the macrotask reset fires", () => {
    vi.useFakeTimers();
    const guard = createDragTapGuard();
    guard.noteDragStart();
    guard.noteDragMove();
    guard.noteDragEnd();
    expect(guard.consumeDragClick()).toBe(true);
    vi.advanceTimersByTime(0);
    expect(guard.consumeDragClick()).toBe(false);
  });

  it("drag end clears the flag via a macrotask when no click follows", () => {
    vi.useFakeTimers();
    const guard = createDragTapGuard();
    guard.noteDragStart();
    guard.noteDragMove();
    guard.noteDragEnd();
    vi.advanceTimersByTime(0);
    expect(guard.consumeDragClick()).toBe(false);
  });

  it("a fresh drag start clears a stale movement flag", () => {
    const guard = createDragTapGuard();
    guard.noteDragStart();
    guard.noteDragMove();
    guard.noteDragStart();
    expect(guard.consumeDragClick()).toBe(false);
  });
});
