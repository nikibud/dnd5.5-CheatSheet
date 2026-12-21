// #50 (PR 56 review): the spent point goes down only after the scroll. The spend is saved on the
// tap; only the counter's display is held (heldCounter.ts), and the hold always ends.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLD_SAFETY_MS, heldUsed, holdCounter, isHeld, releaseHeld, subscribeHeld } from './heldCounter.ts';
import { bottomLimit, statsOrCounterTarget, VIEW_MARGIN } from './returnToPage.ts';

afterEach(() => {
  releaseHeld();
  vi.useRealTimers();
});

describe('held counter display', () => {
  it('shows the old value while the real one is what the Use made it; ends on release', () => {
    const seen = vi.fn();
    const off = subscribeHeld(seen);
    holdCounter('slots:3', 0, 1);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(heldUsed('slots:3', 1)).toBe(0);
    expect(heldUsed('slots:1', 1)).toBe(1); // other counters are untouched
    expect(releaseHeld('slots:3')).toEqual(['slots:3']);
    expect(heldUsed('slots:3', 1)).toBe(1);
    off();
  });

  it('two quick Uses: still the value from before the first, then both points at once', () => {
    holdCounter('slots:3', 0, 1);
    holdCounter('slots:3', 1, 2);
    expect(heldUsed('slots:3', 2)).toBe(0);
    releaseHeld();
    expect(heldUsed('slots:3', 2)).toBe(2);
  });

  it('a change from elsewhere (party sync, the DM, Undo, a rest) shows the real value at once and ends the hold', async () => {
    holdCounter('wild-shape', 0, 1);
    expect(heldUsed('wild-shape', 2)).toBe(2);
    await Promise.resolve();
    expect(isHeld('wild-shape')).toBe(false);
    expect(heldUsed('wild-shape', 1)).toBe(1);
  });

  it(`a safety timeout ends the hold ${HOLD_SAFETY_MS / 1000} s after the last Use`, () => {
    vi.useFakeTimers();
    expect(HOLD_SAFETY_MS).toBeGreaterThanOrEqual(4000);
    expect(HOLD_SAFETY_MS).toBeLessThanOrEqual(6000);
    holdCounter('slots:2', 0, 1);
    vi.advanceTimersByTime(HOLD_SAFETY_MS - 1000);
    holdCounter('slots:2', 1, 2); // another Use restarts the safety timer
    vi.advanceTimersByTime(HOLD_SAFETY_MS - 100);
    expect(heldUsed('slots:2', 2)).toBe(0);
    vi.advanceTimersByTime(200);
    expect(isHeld('slots:2')).toBe(false);
    expect(heldUsed('slots:2', 2)).toBe(2);
  });
});

describe('statsOrCounterTarget (where the page scrolls for a spell)', () => {
  const limit = 844 - VIEW_MARGIN.bottom;
  it('the stats at the top when the slot row then fits fully above the toast', () => {
    // Stats 900 px above the screen, the slot row 400 px under them.
    expect(statsOrCounterTarget({ top: -900 }, { top: -500, bottom: -460 }, 2000, limit)).toBe(2000 - 900 - VIEW_MARGIN.top);
  });
  it('a slot row low on the page: as high as possible with the whole row just above the toast', () => {
    const target = statsOrCounterTarget({ top: -900 }, { top: 100, bottom: 140 }, 2000, limit);
    expect(target).toBe(2000 + 140 - limit);
    // After that scroll the row sits whole on screen, its bottom at the limit.
    expect(140 - (target - 2000)).toBe(limit);
    expect(100 - (target - 2000)).toBeGreaterThan(VIEW_MARGIN.top);
  });
  it('never scrolls past the row (a row taller than the screen keeps its top in view)', () => {
    expect(statsOrCounterTarget({ top: -900 }, { top: 100, bottom: 1400 }, 2000, limit)).toBe(2000 + 100 - VIEW_MARGIN.top);
  });
  it('the limit is above the tab bar and a (tall) toast when they are on screen', () => {
    const at = (top: number) => ({ getClientRects: () => [{}], getBoundingClientRect: () => ({ top }) });
    const root = { querySelector: (sel: string) => (sel === '.use-toast' ? at(600) : sel === '.char-tabbar' ? at(776) : null) } as unknown as ParentNode;
    expect(bottomLimit(844, root)).toBe(600 - VIEW_MARGIN.top);
    const none = { querySelector: () => null } as unknown as ParentNode;
    expect(bottomLimit(844, none)).toBe(844 - VIEW_MARGIN.bottom);
  });
});
