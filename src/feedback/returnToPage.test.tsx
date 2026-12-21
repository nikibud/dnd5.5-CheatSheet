// #50 rework: after a Use the page waits ~2 s for the card effect (a new Use restarts the wait),
// the Tactics card sheet closes, and the page scrolls up to the player stats while the counter
// that changed glows (returnToPage.ts). Only then does the spent point go down on that counter
// (heldCounter.ts: the spend is saved on the tap, the display is held until the reveal).
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/preact";
import { CharacterView } from "../character/CharacterView.tsx";
import { addCharacter, closeCharacterDb } from "../character/store.ts";
import { hashPin } from "../character/pin.ts";
import { clearCardCache } from "../data/loadCards.ts";
import { clearRulesDataCache } from "../character/useRulesData.ts";
import { data, dataFetch } from "../character/testData.ts";
import { druid5 } from "../character/testCharacters.ts";
import type { CharacterRecord } from "../character/schema.ts";
import { EFFECT_MS } from "./cardFeedback.ts";
import {
  counterFor,
  offScreen,
  restartableWait,
  returnTiming,
  scrollTargetFor,
  scrollToStats,
  SHEET_OUT_MS,
  VIEW_MARGIN,
} from "./returnToPage.ts";
import { setFeedbackPref } from "./prefs.ts";

describe("returnTiming", () => {
  it("full motion: waits ~2 s for the whole effect, slides the sheet ~300 ms, smooth scroll, two glows", () => {
    expect(EFFECT_MS).toBe(2000);
    expect(returnTiming({ animations: true, reduce: false })).toEqual({
      waitMs: EFFECT_MS,
      sheetOutMs: SHEET_OUT_MS,
      tabFadeMs: 200,
      scroll: "smooth",
      highlight: "pulse",
    });
    expect(SHEET_OUT_MS).toBeGreaterThanOrEqual(250);
    expect(SHEET_OUT_MS).toBeLessThanOrEqual(350);
  });
  it("reduce motion: no 2 s wait (only the 420 ms colour fade), no slide, an instant jump", () => {
    expect(returnTiming({ animations: true, reduce: true })).toEqual({
      waitMs: 420,
      sheetOutMs: 0,
      tabFadeMs: 0,
      scroll: "auto",
      highlight: "fade",
    });
  });
  it("Animations off: nothing waits or animates", () => {
    for (const reduce of [false, true])
      expect(returnTiming({ animations: false, reduce })).toEqual({
        waitMs: 0,
        sheetOutMs: 0,
        tabFadeMs: 0,
        scroll: "auto",
        highlight: "none",
      });
  });
});

describe("counterFor", () => {
  it("a spell: the slot row of the level spent, in the Spells tab", () => {
    expect(
      counterFor({ kind: "spell", poolKey: "slots:3", slotLevel: 3 }),
    ).toEqual({ selector: '.slots .slot-row[data-level="3"]', tab: "spells" });
    // Upcast: the level actually spent.
    expect(
      counterFor({ kind: "spell", poolKey: "slots:5", slotLevel: 5 })?.selector,
    ).toBe('.slots .slot-row[data-level="5"]');
    expect(
      counterFor({ kind: "spell", poolKey: "pact-slots", slotLevel: 3 }),
    ).toEqual({ selector: '.slots .slot-row[data-level="3"]', tab: "spells" });
  });
  it('a feature: its row in "Uses & rests" (above the tabs); a cantrip: none', () => {
    expect(counterFor({ kind: "feature", poolKey: "wild-shape" })).toEqual({
      selector: '.res-row[data-pool="wild-shape"]',
    });
    expect(counterFor({ kind: "feature", poolKey: 'a"b' })?.selector).toBe(
      '.res-row[data-pool="a\\"b"]',
    );
    expect(counterFor({ kind: "cantrip" })).toBeNull();
  });
});

describe("offScreen / scrollTargetFor", () => {
  it("counts the bottom tab bar and toast as hidden", () => {
    expect(offScreen({ top: 100, bottom: 160 }, 844)).toBe(false);
    expect(offScreen({ top: -10, bottom: 40 }, 844)).toBe(true);
    expect(offScreen({ top: 700, bottom: 760 }, 844)).toBe(true); // behind the toast / tab bar
    expect(offScreen({ top: 600, bottom: 844 - VIEW_MARGIN.bottom }, 844)).toBe(
      false,
    );
  });
  it("centres the counter in the visible area, never above the page top", () => {
    // visible = 844 - 8 - 150 = 686; a 50px row at top -1000 (scrollY 1500) → 1500 - 1000 - 8 - 318 = 174
    expect(scrollTargetFor({ top: -1000, height: 50 }, 1500, 844)).toBe(174);
    expect(scrollTargetFor({ top: -900, height: 50 }, 100, 844)).toBe(0);
  });
});

describe("restartableWait (the 2 s wait after a Use)", () => {
  afterEach(() => vi.useRealTimers());
  const full = returnTiming({ animations: true, reduce: false });

  it("runs once, 2 s after the Use, not before", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const w = restartableWait<string>(run);
    w.restart("a", full);
    vi.advanceTimersByTime(EFFECT_MS - 1);
    expect(run).not.toHaveBeenCalled();
    expect(w.pending).toBe(true);
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("a", full);
    expect(w.pending).toBe(false);
  });

  it("a second Use during the wait starts it again: one run, 2 s after the last Use, with its value", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const w = restartableWait<string>(run);
    w.restart("first", full);
    vi.advanceTimersByTime(1500);
    w.restart("second", full);
    vi.advanceTimersByTime(1500);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith("second", full);
    vi.advanceTimersByTime(5000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("reduce motion skips the 2 s wait; Animations off runs at once; cancel drops it", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const w = restartableWait<string>(run);
    w.restart("r", returnTiming({ animations: true, reduce: true }));
    vi.advanceTimersByTime(420);
    expect(run).toHaveBeenCalledTimes(1);
    w.restart("off", returnTiming({ animations: false, reduce: false }));
    expect(run).toHaveBeenCalledTimes(2);
    w.restart("x", full);
    w.cancel();
    vi.advanceTimersByTime(EFFECT_MS * 2);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("scrollToStats", () => {
  const box = (top: number) =>
    ({ getBoundingClientRect: () => ({ top }) }) as unknown as Element;
  it("scrolls up so the stats sit at the top; never down, nothing when already there", async () => {
    const spy = vi.fn();
    window.scrollTo = spy as unknown as typeof window.scrollTo;
    Object.defineProperty(window, "scrollY", { value: 1500, configurable: true });
    const auto = returnTiming({ animations: false, reduce: false });
    expect(await scrollToStats(box(-1200), auto)).toBe(true);
    expect(spy).toHaveBeenCalledWith({ top: 1500 - 1200 - VIEW_MARGIN.top, behavior: "auto" });
    spy.mockClear();
    expect(await scrollToStats(box(300), auto)).toBe(false);
    expect(await scrollToStats(box(VIEW_MARGIN.top), auto)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });
});

// ---- on the real page (jsdom: no layout, so getClientRects / getBoundingClientRect are stubbed) ----

const scrollTo = vi.fn();
const rects = new Map<string, number>(); // selector → top
const glowed: Element[] = [];
beforeEach(() => {
  vi.stubGlobal("fetch", dataFetch());
  localStorage.clear();
  sessionStorage.clear();
  scrollTo.mockClear();
  // A smooth scroll "ends" right away (jsdom has no scrolling), so a reveal never lingers into the next test.
  scrollTo.mockImplementation(() => {
    setTimeout(() => window.dispatchEvent(new Event("scrollend")), 0);
  });
  rects.clear();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  glowed.length = 0;
  (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element) {
    // The counter's gold ring: remember which counter it was on (it is removed when done).
    if (this.classList.contains("fx-counter-glow") && this.parentElement) glowed.push(this.parentElement);
    return { finished: Promise.resolve(), cancel() {} };
  };
  // Visible = not inside a hidden tab panel; a slot row sits far below the screen unless told otherwise.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
    this: Element,
  ) {
    return (this.closest("[hidden]") ? [] : [{}]) as unknown as DOMRectList;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      // The page is scrolled down: the stats (HP panel) are above the screen, the slot row 300 px
      // under them (it fits on screen once the stats are at the top).
      const top = this.matches(".slot-row")
        ? (rects.get(".slot-row") ?? -600)
        : this.matches(".hp-panel")
          ? (rects.get(".hp-panel") ?? -900)
          : this.matches(".use-toast")
            ? (rects.get(".use-toast") ?? 200)
            : 200;
      return {
        top,
        bottom: top + 40,
        height: 40,
        left: 0,
        right: 300,
        width: 300,
        x: 0,
        y: top,
        toJSON() {},
      } as DOMRect;
    },
  );
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  clearCardCache();
  clearRulesDataCache();
  vi.unstubAllGlobals();
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
  await closeCharacterDb();
  globalThis.indexedDB = new IDBFactory();
  location.hash = "";
});

async function open(record: CharacterRecord, tab: string) {
  await addCharacter({ ...record, pin: await hashPin("1234") });
  sessionStorage.setItem("dnd55.unlocked", JSON.stringify([record.id]));
  location.hash = `#/character/${record.id}?tab=${tab}`;
  render(<CharacterView />);
  await screen.findByRole("tablist", { name: "Character sections" });
}

async function sheetFor(tipSummary: string, cardName: string) {
  const panel = document.getElementById("char-panel-tactics")!;
  await within(panel).findByRole("heading", { name: "Opening move" });
  const row = within(panel)
    .getByText(tipSummary, { selector: ".tactics-tip-phrase" })
    .closest("summary")!;
  fireEvent.click(row);
  const link = within(row.closest("details")!).getByRole("button", {
    name: cardName,
  });
  fireEvent.click(link);
  return { link, sheet: await screen.findByRole("dialog", { name: cardName }) };
}

const slotRow = (level: number) =>
  document.querySelector<HTMLElement>(
    `.slots .slot-row[data-level="${level}"]`,
  )!;

/** What the slot row shows (without its screen-reader text), and its full pips. */
const shownSlots = (level: number) => {
  const c = slotRow(level).querySelector(".slot-left")!.cloneNode(true) as Element;
  c.querySelectorAll(".visually-hidden").forEach((v) => v.remove());
  return {
    text: c.textContent!.trim(),
    full: slotRow(level).querySelectorAll(".slot-pip.is-full").length,
    spoken: slotRow(level).querySelector(".slot-left .visually-hidden")!.textContent!.trim(),
  };
};

const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Where the page scrolls to: the HP panel (-900 px above the screen at scrollY 2000) at the top. */
const STATS_TOP = 2000 - 900 - VIEW_MARGIN.top;

async function useOnSpellsTab(name: RegExp) {
  const card = screen
    .getByRole("heading", { name: "Call Lightning" })
    .closest("article")!;
  const use = within(card).getByRole("button", { name });
  use.focus();
  fireEvent.click(use);
  return use;
}

describe("back to the page after a Use", () => {
  beforeEach(() => {
    Object.defineProperty(window, "scrollY", { value: 2000, configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("Tactics sheet, spell Use: waits ~2 s, the sheet closes, the Spells tab shows, the page scrolls up to the stats, the slot row glows and gets focus", async () => {
    await open(druid5(data), "tactics");
    const { sheet } = await sheetFor("Call Lightning early", "Call Lightning");
    fireEvent.click(
      within(sheet).getByRole("button", { name: /^Use Call Lightning with a/ }),
    );
    // The sheet stays while the whole Use effect plays (stars included).
    await sleepMs(EFFECT_MS - 300);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(sheet.classList.contains("fx-sheet-out")).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 2000,
    });
    await waitFor(() => expect(document.activeElement).toBe(slotRow(3)));
    expect(
      screen.getByRole("tab", { name: /Spells/ }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(slotRow(3).textContent).toContain("1 of 2");
    expect(scrollTo).toHaveBeenCalledWith({ top: STATS_TOP, behavior: "smooth" });
    await waitFor(() => expect(glowed).toContain(slotRow(3)), { timeout: 2000 });
  }, 10000);

  it("Tactics sheet: a second Use during the wait starts it again (one close, one scroll)", async () => {
    await open(druid5(data), "tactics");
    const { sheet } = await sheetFor("Call Lightning early", "Call Lightning");
    const use = () =>
      fireEvent.click(
        within(sheet).getByRole("button", { name: /^Use Call Lightning with a/ }),
      );
    use();
    await sleepMs(1200);
    use();
    await sleepMs(1200); // 2.4 s after the first Use, 1.2 s after the second
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(sheet.classList.contains("fx-sheet-out")).toBe(false);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 2000,
    });
    await waitFor(() => expect(document.activeElement).toBe(slotRow(3)));
    expect(slotRow(3).textContent).toContain("0 of 2");
    expect(scrollTo).toHaveBeenCalledTimes(1);
  }, 10000);

  it("Animations off: no wait, no slide, an instant jump and no glow", async () => {
    setFeedbackPref("animations", false);
    await open(druid5(data), "tactics");
    const { sheet } = await sheetFor("Call Lightning early", "Call Lightning");
    fireEvent.click(
      within(sheet).getByRole("button", { name: /^Use Call Lightning with a/ }),
    );
    await waitFor(() => expect(document.activeElement).toBe(slotRow(3)));
    expect(sheet.classList.contains("fx-sheet-out")).toBe(false);
    expect(scrollTo).toHaveBeenCalledWith({ top: STATS_TOP, behavior: "auto" });
    expect(slotRow(3).querySelector(".fx-counter-glow")).toBeNull();
  });

  it("a cantrip in the sheet: the sheet closes, the page scrolls up to the stats and focus goes back to the card name", async () => {
    setFeedbackPref("animations", false);
    await open(druid5(data), "tactics");
    const panel = document.getElementById("char-panel-tactics")!;
    await within(panel).findByRole("heading", { name: "Every turn" });
    const { link, sheet } = await sheetFor(
      "Light and throw Produce Flame",
      "Produce Flame",
    );
    fireEvent.click(
      within(sheet).getByRole("button", { name: /^Cast Produce Flame/ }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(scrollTo).toHaveBeenCalledWith({ top: STATS_TOP, behavior: "auto" });
    expect(
      screen
        .getByRole("tab", { name: /Tactics/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("a refused Use (no slot left) keeps the sheet open", async () => {
    setFeedbackPref("animations", false);
    await open(
      { ...druid5(data), resources: { "slots:3": { spent: 2 } } },
      "tactics",
    );
    const { sheet } = await sheetFor("Call Lightning early", "Call Lightning");
    const use = within(sheet).getByRole("button", {
      name: /^Use Call Lightning/,
    });
    expect((use as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(use);
    await sleepMs(50);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("Close during the wait closes the sheet once, focus back on the card name, no scroll later", async () => {
    await open(druid5(data), "tactics");
    const { link, sheet } = await sheetFor(
      "Call Lightning early",
      "Call Lightning",
    );
    fireEvent.click(
      within(sheet).getByRole("button", { name: /^Use Call Lightning with a/ }),
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(link);
    // No reveal comes: the slot row shows the real count at once (cancel ends the hold).
    await waitFor(() => expect(shownSlots(3).text).toBe("1 of 2"));
    await sleepMs(EFFECT_MS + 400);
    expect(document.activeElement).toBe(link);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("tab", { name: /Tactics/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
  }, 10000);

  it("Spells tab: a spell Use waits ~2 s, then scrolls up to the stats; the slot row glows; focus stays on the Use button", async () => {
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(EFFECT_MS - 300);
    expect(scrollTo).not.toHaveBeenCalled(); // not while the stars fly
    await waitFor(
      () =>
        expect(scrollTo).toHaveBeenCalledWith({
          top: STATS_TOP,
          behavior: "smooth",
        }),
      { timeout: 2000 },
    );
    expect(document.activeElement?.textContent).toMatch(/^Use/);
    await waitFor(() => expect(glowed).toContain(slotRow(3)), { timeout: 2000 });
  }, 10000);

  it("Spells tab: quick Uses restart the wait; one scroll, ~2 s after the last", async () => {
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(1200);
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(1200);
    expect(scrollTo).not.toHaveBeenCalled();
    await waitFor(() => expect(scrollTo).toHaveBeenCalled(), { timeout: 2000 });
    await sleepMs(300);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  }, 10000);

  it("reduce motion: no 2 s wait, an instant jump up to the stats", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }));
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await waitFor(
      () =>
        expect(scrollTo).toHaveBeenCalledWith({
          top: STATS_TOP,
          behavior: "auto",
        }),
      { timeout: 800 },
    );
    expect(document.querySelector(".fx-stars")).toBeNull();
  });

  it("Spells tab: no scroll when the stats are already on screen; a cantrip Cast scrolls up too", async () => {
    rects.set(".hp-panel", 40);
    rects.set(".slot-row", 340);
    setFeedbackPref("animations", false);
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(50);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(slotRow(3).textContent).toContain("1 of 2");
    rects.delete(".hp-panel");
    rects.delete(".slot-row");
    const flame = screen
      .getByRole("heading", { name: "Produce Flame" })
      .closest("article")!;
    fireEvent.click(within(flame).getByRole("button", { name: /^Cast Produce Flame/ }));
    await waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ top: STATS_TOP, behavior: "auto" }),
    );
  });

  it("the spent point goes down only after the scroll: the old count during the wait (saved and announced at once), then the pip drains and the number ticks", async () => {
    const animated: string[] = [];
    (Element.prototype as unknown as { animate: unknown }).animate = function (this: Element) {
      animated.push(this.className.toString());
      return { finished: Promise.resolve(), cancel() {} };
    };
    await open(druid5(data), "spells");
    expect(shownSlots(3)).toMatchObject({ text: "2 of 2", full: 2 });
    const use = await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(50);
    // Spent already: the button counts it, the screen reader hears the real count…
    expect(use.textContent).toContain("1 left");
    expect(shownSlots(3).spoken).toBe("1 of 2 level 3 slots left");
    // …but the slot row still shows the old count while the stars fly.
    expect(shownSlots(3)).toMatchObject({ text: "2 of 2", full: 2 });
    await sleepMs(EFFECT_MS - 400);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(shownSlots(3).text).toBe("2 of 2");
    await waitFor(() => expect(scrollTo).toHaveBeenCalled(), { timeout: 2000 });
    await waitFor(() => expect(shownSlots(3)).toMatchObject({ text: "1 of 2", full: 1 }));
    await waitFor(() =>
      expect(animated).toEqual(
        expect.arrayContaining(["fx-counter-glow", "slot-pip fx-pip-drop", "fx-pip-ghost", "fx-num-ghost"]),
      ),
    );
    // Only the spent pip drains.
    expect(animated.filter((c) => c === "fx-pip-ghost")).toHaveLength(1);
  }, 10000);

  it("two quick Uses: both points stay up during the wait and drop together at the one reveal", async () => {
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(800);
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(EFFECT_MS - 400);
    expect(shownSlots(3)).toMatchObject({ text: "2 of 2", full: 2, spoken: "0 of 2 level 3 slots left" });
    await waitFor(() => expect(shownSlots(3)).toMatchObject({ text: "0 of 2", full: 0 }), { timeout: 2000 });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  }, 10000);

  it("reduce motion / Animations off: nothing is held, the new count shows on the tap", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("reduce"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }));
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await waitFor(() => expect(shownSlots(3)).toMatchObject({ text: "1 of 2", full: 1 }));
    vi.unstubAllGlobals();
    vi.stubGlobal("fetch", dataFetch());
    setFeedbackPref("animations", false);
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await waitFor(() => expect(shownSlots(3)).toMatchObject({ text: "0 of 2", full: 0 }));
  });

  it("a change from elsewhere during the wait (here the slot row's own Use) shows the real count at once", async () => {
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    await sleepMs(50);
    expect(shownSlots(3).text).toBe("2 of 2");
    fireEvent.click(within(slotRow(3)).getByRole("button", { name: /^Use a level 3 slot/ }));
    await waitFor(() => expect(shownSlots(3)).toMatchObject({ text: "0 of 2", full: 0 }));
    await sleepMs(50);
    expect(shownSlots(3).text).toBe("0 of 2");
  });

  it("a slot row low on the page: scrolls only until the whole row sits above the toast, then the point goes down", async () => {
    rects.set(".slot-row", 0); // 900 px under the stats: no room for both
    rects.set(".use-toast", 560); // a toast on screen, high (two lines)
    await open(druid5(data), "spells");
    await useOnSpellsTab(/^Use Call Lightning with a/);
    const limit = Math.min(window.innerHeight - VIEW_MARGIN.bottom, 560 - VIEW_MARGIN.top);
    await waitFor(
      () => expect(scrollTo).toHaveBeenCalledWith({ top: 2000 + 40 - limit, behavior: "smooth" }),
      { timeout: 3000 },
    );
    await waitFor(() => expect(shownSlots(3).text).toBe("1 of 2"));
  }, 10000);
});
