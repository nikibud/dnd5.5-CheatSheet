// #50 rework: after a Use in the Tactics card sheet the sheet closes and the page shows the
// counter that changed; a spell Use on the Spells tab scrolls to its slot row (returnToPage.ts).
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
import { BURST_MS } from "./cardFeedback.ts";
import {
  counterFor,
  offScreen,
  returnTiming,
  scrollTargetFor,
  SHEET_OUT_MS,
  VIEW_MARGIN,
} from "./returnToPage.ts";
import { setFeedbackPref } from "./prefs.ts";

describe("returnTiming", () => {
  it("full motion: waits for the burst, slides the sheet ~300 ms, smooth scroll, two glows", () => {
    expect(returnTiming({ animations: true, reduce: false })).toEqual({
      waitMs: BURST_MS + 40,
      sheetOutMs: SHEET_OUT_MS,
      tabFadeMs: 200,
      scroll: "smooth",
      highlight: "pulse",
    });
    expect(SHEET_OUT_MS).toBeGreaterThanOrEqual(250);
    expect(SHEET_OUT_MS).toBeLessThanOrEqual(350);
  });
  it("reduce motion: no slide, no fade-in, an instant jump, one short colour fade", () => {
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

// ---- on the real page (jsdom: no layout, so getClientRects / getBoundingClientRect are stubbed) ----

const scrollTo = vi.fn();
const rects = new Map<string, number>(); // selector → top
beforeEach(() => {
  vi.stubGlobal("fetch", dataFetch());
  localStorage.clear();
  sessionStorage.clear();
  scrollTo.mockClear();
  rects.clear();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
  (Element.prototype as unknown as { animate: unknown }).animate = function () {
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
      const top = this.matches(".slot-row")
        ? (rects.get(".slot-row") ?? 1200)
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

describe("back to the page after a Use", () => {
  it("Tactics sheet, spell Use: the sheet closes, the Spells tab shows, the slot row is scrolled to, glows and gets focus", async () => {
    await open(druid5(data), "tactics");
    const { sheet } = await sheetFor("Call Lightning early", "Call Lightning");
    fireEvent.click(
      within(sheet).getByRole("button", { name: /^Use Call Lightning with a/ }),
    );
    // The sheet stays while the Use effect plays.
    expect(screen.getByRole("dialog")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), {
      timeout: 2000,
    });
    await waitFor(() => expect(document.activeElement).toBe(slotRow(3)));
    expect(
      screen.getByRole("tab", { name: /Spells/ }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(slotRow(3).textContent).toContain("1 of 2");
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "smooth" }),
    );
    await waitFor(
      () => expect(slotRow(3).querySelector(".fx-counter-glow")).toBeTruthy(),
      { timeout: 2000 },
    );
  });

  it("Animations off: no wait, no slide, an instant jump and no glow", async () => {
    setFeedbackPref("animations", false);
    await open(druid5(data), "tactics");
    const { sheet } = await sheetFor("Call Lightning early", "Call Lightning");
    fireEvent.click(
      within(sheet).getByRole("button", { name: /^Use Call Lightning with a/ }),
    );
    await waitFor(() => expect(document.activeElement).toBe(slotRow(3)));
    expect(sheet.classList.contains("fx-sheet-out")).toBe(false);
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "auto" }),
    );
    expect(slotRow(3).querySelector(".fx-counter-glow")).toBeNull();
  });

  it("a cantrip in the sheet: the sheet closes and focus goes back to the card name", async () => {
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
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("Close during the wait closes the sheet once, focus back on the card name", async () => {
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
    await new Promise((r) => setTimeout(r, BURST_MS + 400));
    expect(document.activeElement).toBe(link);
    expect(
      screen
        .getByRole("tab", { name: /Tactics/ })
        .getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("Spells tab: a spell Use scrolls to its slot row when off-screen; focus stays on the Use button", async () => {
    await open(druid5(data), "spells");
    const card = screen
      .getByRole("heading", { name: "Call Lightning" })
      .closest("article")!;
    const use = within(card).getByRole("button", {
      name: /^Use Call Lightning with a/,
    });
    use.focus();
    fireEvent.click(use);
    expect(scrollTo).not.toHaveBeenCalled(); // not before the burst
    await waitFor(
      () =>
        expect(scrollTo).toHaveBeenCalledWith(
          expect.objectContaining({ behavior: "smooth" }),
        ),
      { timeout: 2000 },
    );
    expect(document.activeElement?.textContent).toMatch(/^Use/);
    await waitFor(
      () => expect(slotRow(3).querySelector(".fx-counter-glow")).toBeTruthy(),
      { timeout: 2000 },
    );
  });

  it("Spells tab: no scroll when the slot row is already on screen", async () => {
    rects.set(".slot-row", 120);
    setFeedbackPref("animations", false);
    await open(druid5(data), "spells");
    const card = screen
      .getByRole("heading", { name: "Call Lightning" })
      .closest("article")!;
    fireEvent.click(
      within(card).getByRole("button", { name: /^Use Call Lightning with a/ }),
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
