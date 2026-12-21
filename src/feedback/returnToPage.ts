// Back to the character page after a Use (#50, reworks from the PR 56 review): "after a use of a
// card spell … a smooth transition to the player page", then "after pressing the use button …
// wait two sec, let the animation play out … and only then scroll up to the player stats".
//
// Every Use / Cast plays the card effect (glow, sparks and stars, about 2 s: cardFeedback.ts). The
// page waits for it (EFFECT_MS); a new Use during the wait starts the wait again (one move, after
// the last tap). Then:
//  - From the Tactics tab's card sheet (a modal <dialog>): the sheet slides down and fades
//    (~300 ms); for a spell the page shows the Spells tab (its slot rows sit right under the stats).
//  - On the page itself: nothing else first.
// Then the page scrolls smoothly up to the player stats: the HP panel at the top of the character
// page (HP ring, then "Uses & rests" under it), as long as the counter that changed (the slot row
// of the level spent, or the feature's "Uses & rests" row) then also fits fully on screen above the
// bottom tab bar and the toast. If it doesn't (a slot row low in the Spells tab), the page scrolls
// only as far as needed to show that row whole, just above the toast; never past the row.
// Only then does the spent point go down (PR 56 review: "first do the scroll and then take one
// point off the spell slot so the user could see the point go down"): the spend itself happened on
// the tap (record, storage and the Use buttons are right at once), but the counter kept showing
// the old count (heldCounter.ts) until now; its pip drains and its number ticks down, while the
// counter glows twice in gold, so the player sees what was spent. Several quick Uses: every held
// point drops at that one reveal. From the sheet, focus goes to that counter (a screen reader reads "Level 3 … 1 of 2
// left"); with no counter (a cantrip) the page still scrolls up to the stats and focus goes back to the
// card name. On the page focus stays on the Use button. A cantrip glows no counter but still scrolls.
//
// Reduce motion or Animations off (feedback/prefs.ts): no stars, no 2 s wait, no slide, no fade-in,
// no held count (the counter shows the new value on the tap) and no smooth scroll (an instant
// jump); with reduce motion the card's short colour fade (420 ms)
// still shows before the sheet goes and the counter gets a short colour fade, with Animations off
// nothing animates or waits at all. A refused Use fires no CARD_USED_EVENT, so nothing happens.
import type { CardUsedDetail } from "../character/ResourceTracker.tsx";
import { EFFECT_MS } from "./cardFeedback.ts";
import { canAnimate, prefersReducedMotion } from "./motion.ts";
import { getFeedbackPref } from "./prefs.ts";
import { heldKeys, releaseHeld } from "./heldCounter.ts";
import "./return.css";

export interface ReturnTiming {
  /** How long the card's Use effect plays before the sheet closes / the page scrolls (restarted by another Use). */
  waitMs: number;
  /** The sheet's slide-down + fade; 0 = it closes at once. */
  sheetOutMs: number;
  /** The new tab's fade-in when the counter is in another tab; 0 = none. */
  tabFadeMs: number;
  scroll: ScrollBehavior;
  /** The glow on the counter: two pulses, one short colour fade (reduce motion), or none. */
  highlight: "pulse" | "fade" | "none";
}

export const SHEET_OUT_MS = 300;

/** Timings for the phone's settings: full motion, reduce motion, or Animations switched off. */
export function returnTiming(o: {
  animations: boolean;
  reduce: boolean;
}): ReturnTiming {
  if (!o.animations)
    return {
      waitMs: 0,
      sheetOutMs: 0,
      tabFadeMs: 0,
      scroll: "auto",
      highlight: "none",
    };
  // Reduce motion: the card's colour fade (420 ms in cardFeedback) is the "it worked" sign, so it
  // is still shown before the sheet goes; then everything else is instant.
  if (o.reduce)
    return {
      waitMs: 420,
      sheetOutMs: 0,
      tabFadeMs: 0,
      scroll: "auto",
      highlight: "fade",
    };
  return {
    waitMs: EFFECT_MS,
    sheetOutMs: SHEET_OUT_MS,
    tabFadeMs: 200,
    scroll: "smooth",
    highlight: "pulse",
  };
}

export const currentReturnTiming = (): ReturnTiming =>
  returnTiming({
    animations: getFeedbackPref("animations"),
    reduce: prefersReducedMotion(),
  });

/** The counter a Use changed: a CSS selector on the character page, and the tab it sits in (none = above the tabs). */
export interface CounterRef {
  selector: string;
  tab?: "spells";
}

const attr = (v: string) => v.replace(/["\\]/g, "\\$&");

export function counterFor(
  d: Pick<CardUsedDetail, "kind" | "poolKey" | "slotLevel">,
): CounterRef | null {
  if (d.kind === "cantrip" || !d.poolKey) return null;
  if (d.kind === "spell") {
    // Spell slot rows at the top of the Spells tab (SlotPips: data-level; a Pact Magic row has the pact level).
    const level = d.slotLevel ?? Number(d.poolKey.split(":")[1]);
    return {
      selector: Number.isFinite(level)
        ? `.slots .slot-row[data-level="${level}"]`
        : ".slots",
      tab: "spells",
    };
  }
  // A feature's uses (or the pool it spends, e.g. Channel Divinity): a row of the "Uses & rests" panel.
  return { selector: `.res-row[data-pool="${attr(d.poolKey)}"]` };
}

/** The player stats at the top of the character page: the HP panel (HP ring, temp HP, death saves). */
export const STATS_SELECTOR = ".hp-panel";

/** Space the fixed bits take: the bottom tab bar + the toast above it, a little air at the top. */
export const VIEW_MARGIN = { top: 8, bottom: 150 };

/** Is this box (getBoundingClientRect) partly hidden off the screen or behind the bottom bar / toast? */
export function offScreen(
  r: Pick<DOMRect, "top" | "bottom">,
  viewportH: number,
  m = VIEW_MARGIN,
): boolean {
  return r.top < m.top || r.bottom > viewportH - m.bottom;
}

/** Where to scroll so the box sits in the middle of the visible area (above the tab bar and toast). */
export function scrollTargetFor(
  r: Pick<DOMRect, "top" | "height">,
  scrollY: number,
  viewportH: number,
  m = VIEW_MARGIN,
): number {
  const visible = viewportH - m.top - m.bottom;
  return Math.max(
    0,
    Math.round(scrollY + r.top - m.top - Math.max(0, (visible - r.height) / 2)),
  );
}

/**
 * The lowest point on screen a counter may reach: above the bottom tab bar and the toast (both
 * measured when on screen, e.g. a two-line toast), and never lower than VIEW_MARGIN.bottom allows.
 */
export function bottomLimit(viewportH: number, root: ParentNode = document): number {
  let limit = viewportH - VIEW_MARGIN.bottom;
  for (const sel of [".char-tabbar", ".use-toast"]) {
    const el = root.querySelector(sel);
    if (!el || !el.getClientRects().length) continue;
    const top = el.getBoundingClientRect().top;
    // Only bars fixed at the bottom of the screen count.
    if (top > viewportH / 2 && top < viewportH)
      limit = Math.min(limit, top - VIEW_MARGIN.top);
  }
  return limit;
}

/**
 * Where to scroll after a Use (#50): the stats (HP panel) at the top when the counter then still
 * fits fully above `limit` (the tab bar / toast); else as high as possible with the counter's
 * bottom at `limit`, never past the counter's top. Boxes are getBoundingClientRect() values.
 */
export function statsOrCounterTarget(
  stats: Pick<DOMRect, "top">,
  counter: Pick<DOMRect, "top" | "bottom">,
  scrollY: number,
  limit: number,
  m = VIEW_MARGIN,
): number {
  const toStats = scrollY + stats.top - m.top;
  if (counter.bottom - stats.top + m.top <= limit)
    return Math.max(0, Math.round(toStats));
  const toCounter = scrollY + counter.bottom - limit;
  return Math.max(
    0,
    Math.round(Math.min(toCounter, scrollY + counter.top - m.top)),
  );
}

/**
 * Scrolls so the stats are at the top and the counter `el` is in view (statsOrCounterTarget); no
 * move when both already are. Returns whether it scrolled.
 */
export async function scrollToStatsAndCounter(
  stats: Element,
  el: Element,
  t: ReturnTiming,
): Promise<boolean> {
  const s = stats.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const limit = bottomLimit(window.innerHeight);
  // Already fine: the stats at (or below) the top and the whole counter on screen.
  if (s.top >= VIEW_MARGIN.top && r.top >= VIEW_MARGIN.top && r.bottom <= limit)
    return false;
  const top = statsOrCounterTarget(s, r, window.scrollY, limit);
  if (Math.abs(top - window.scrollY) < 2) return false;
  window.scrollTo({ top, behavior: t.scroll });
  if (t.scroll === "smooth") await scrollEnd(1200);
  return true;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const frame = () =>
  new Promise<void>((r) =>
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame(() => r())
      : setTimeout(r, 16),
  );

/** Waits for a smooth scroll to end (scrollend; a timer where the browser has none). */
function scrollEnd(maxMs: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      window.removeEventListener("scrollend", end);
      resolve();
    };
    window.addEventListener("scrollend", end);
    setTimeout(end, maxMs);
  });
}

/** Scrolls `el` into view if it is off-screen. Returns whether it scrolled. */
export async function scrollToCounter(
  el: Element,
  t: ReturnTiming,
): Promise<boolean> {
  const r = el.getBoundingClientRect();
  if (!offScreen(r, window.innerHeight)) return false;
  const top = scrollTargetFor(r, window.scrollY, window.innerHeight);
  if (Math.abs(top - window.scrollY) < 2) return false;
  window.scrollTo({ top, behavior: t.scroll });
  if (t.scroll === "smooth") await scrollEnd(900);
  return true;
}

/** The counter's glow: a ring in the page's gold, twice (or one short fade with reduce motion). */
export function highlightCounter(
  el: Element,
  t: ReturnTiming,
): Animation | null {
  if (t.highlight === "none" || !canAnimate(el)) return null;
  el.querySelector(":scope > .fx-counter-glow")?.remove();
  el.classList.add("fx-counter-target");
  const ring = document.createElement("span");
  ring.className = "fx-counter-glow";
  ring.setAttribute("aria-hidden", "true");
  el.appendChild(ring);
  const anim = ring.animate(
    t.highlight === "fade"
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }]
      : [
          { opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { opacity: 0.25, offset: 0.45 },
          { opacity: 1, offset: 0.65 },
          { opacity: 0 },
        ],
    { duration: t.highlight === "fade" ? 700 : 1300, easing: "ease-in-out" },
  );
  const done = () => {
    ring.remove();
    if (!el.querySelector(":scope > .fx-counter-glow"))
      el.classList.remove("fx-counter-target");
  };
  anim.finished.then(done, done);
  return anim;
}

/** The element of a held counter key ("slots:3", "pact-slots", a card id) on the page. */
function heldCounterEl(root: ParentNode, key: string): HTMLElement | null {
  const spell = key === "pact-slots" || key.startsWith("slots:");
  const ref = counterFor({ kind: spell ? "spell" : "feature", poolKey: key });
  return ref ? (root.querySelector(ref.selector) as HTMLElement | null) : null;
}

const PIPS = ".slot-pip.is-full, .res-pip.is-full";
const NUMBER = ".slot-left, .res-left, .res-big";
/** The number as seen (without the screen-reader text). */
const shownNumber = (el: Element | null) => {
  if (!el) return "";
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll(".visually-hidden").forEach((v) => v.remove());
  return (c.textContent ?? "").trim();
};

/** The pip that was just spent drains: its old fill shrinks and fades out of it. */
function drainPip(pip: HTMLElement) {
  if (!canAnimate(pip)) return;
  const ghost = document.createElement("span");
  ghost.className = "fx-pip-ghost";
  ghost.setAttribute("aria-hidden", "true");
  pip.classList.add("fx-pip-drop");
  pip.appendChild(ghost);
  pip.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.3)", offset: 0.3 },
      { transform: "scale(1)" },
    ],
    { duration: 700, easing: "ease-in-out" },
  );
  const a = ghost.animate(
    [
      { transform: "scale(1)", opacity: 1 },
      { transform: "scale(1.1)", opacity: 1, offset: 0.3 },
      { transform: "scale(0.1)", opacity: 0 },
    ],
    { duration: 700, easing: "ease-in" },
  );
  const done = () => {
    ghost.remove();
    pip.classList.remove("fx-pip-drop");
  };
  a.finished.then(done, done);
}

/** The count ticks down: the old number slides up and out, the new one comes up from below. */
function tickNumber(num: HTMLElement, old: string) {
  if (!canAnimate(num) || !old) return;
  const ghost = document.createElement("span");
  ghost.className = "fx-num-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.textContent = old;
  num.classList.add("fx-num-tick");
  num.appendChild(ghost);
  const a = ghost.animate(
    [
      { transform: "translateY(0)", opacity: 1 },
      { transform: "translateY(-90%)", opacity: 0 },
    ],
    { duration: 420, easing: "ease-in" },
  );
  num.animate(
    [
      { transform: "translateY(90%)", opacity: 0, offset: 0 },
      { transform: "translateY(90%)", opacity: 0, offset: 0.35 },
      { transform: "translateY(0)", opacity: 1 },
    ],
    { duration: 620, easing: "cubic-bezier(.2,.8,.3,1.2)" },
  );
  const done = () => {
    ghost.remove();
    num.classList.remove("fx-num-tick");
  };
  a.finished.then(done, done);
}

/**
 * The reveal (#50): every counter held since the Use(s) shows its real value now; with full
 * motion the spent pips drain and the number ticks down. With nothing held it does nothing.
 */
export async function dropHeld(
  root: ParentNode,
  t: ReturnTiming,
): Promise<void> {
  const keys = heldKeys();
  if (!keys.length) return;
  const before = keys
    .map((k) => heldCounterEl(root, k))
    .filter((el): el is HTMLElement => !!el)
    .map((el) => ({
      el,
      full: [...el.querySelectorAll<HTMLElement>(PIPS)],
      num: shownNumber(el.querySelector(NUMBER)),
    }));
  releaseHeld();
  if (t.highlight !== "pulse") return;
  const changed = (b: (typeof before)[number]) =>
    shownNumber(b.el.querySelector(NUMBER)) !== b.num ||
    b.full.some((p) => !p.classList.contains("is-full"));
  // Wait for the render that shows the real counts.
  for (let i = 0; i < 8 && !before.every(changed); i++) await frame();
  for (const b of before) {
    if (!changed(b)) continue;
    b.full.filter((p) => !p.classList.contains("is-full")).forEach(drainPip);
    const num = b.el.querySelector<HTMLElement>(NUMBER);
    if (num && shownNumber(num) !== b.num) tickNumber(num, b.num);
  }
}

/** Fades the newly shown tab panel in (only when the counter is in another tab). */
function fadeIn(el: Element | null, t: ReturnTiming) {
  if (!t.tabFadeMs || !canAnimate(el)) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: t.tabFadeMs,
    easing: "ease-out",
  });
}

/** Moves focus to the counter without scrolling (we scroll ourselves); it becomes focusable for that. */
function focusCounter(el: HTMLElement) {
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
}

/** Scrolls up so the player stats sit at the top of the screen; never down. Returns whether it scrolled. */
export async function scrollToStats(
  stats: Element,
  t: ReturnTiming,
): Promise<boolean> {
  const r = stats.getBoundingClientRect();
  if (r.top >= VIEW_MARGIN.top) return false;
  const top = Math.max(0, Math.round(window.scrollY + r.top - VIEW_MARGIN.top));
  if (Math.abs(top - window.scrollY) < 2) return false;
  window.scrollTo({ top, behavior: t.scroll });
  if (t.scroll === "smooth") await scrollEnd(1200);
  return true;
}

export interface RevealOptions {
  /** Shows a tab of the character page without its own jump to the top. */
  showTab?: (tab: "spells") => void;
  /** Focus the counter (after the sheet closed), else `fallbackFocus`. */
  focus?: boolean;
  fallbackFocus?: HTMLElement | null;
  timing?: ReturnTiming;
}

/**
 * After a Use (and its wait): shows the tab of the counter `d` changed, scrolls up to the player
 * stats on the character page `root`, and highlights the counter (from the sheet: focuses it).
 * Resolves with the counter, or null when there is none (a cantrip: it still scrolls up) or it can't be found.
 */
export async function revealCounter(
  root: ParentNode,
  d: CardUsedDetail,
  o: RevealOptions = {},
): Promise<HTMLElement | null> {
  const t = o.timing ?? currentReturnTiming();
  const ref = counterFor(d);
  const giveBack = async () => {
    // Whatever happens, no counter stays on its old value.
    await dropHeld(root, t);
    if (o.focus) o.fallbackFocus?.focus();
    return null;
  };
  if (!ref) {
    // A cantrip spends nothing, but the page still goes back up to the stats (user's ask on PR 56).
    const stats = d.kind === "cantrip" ? root.querySelector(STATS_SELECTOR) : null;
    if (stats) await scrollToStats(stats, t);
    return giveBack();
  }
  if (ref.tab && o.showTab) {
    const panel =
      (root.querySelector(ref.selector) as HTMLElement | null)?.closest(
        '[role="tabpanel"]',
      ) ?? null;
    if (panel?.hasAttribute("hidden")) {
      o.showTab(ref.tab);
      // Wait for the render that un-hides it.
      for (let i = 0; i < 5 && panel.hasAttribute("hidden"); i++) await frame();
      fadeIn(panel, t);
    }
  }
  const el = root.querySelector(ref.selector) as HTMLElement | null;
  if (!el || !el.getClientRects().length) return giveBack();
  if (o.focus) focusCounter(el);
  const stats = root.querySelector(STATS_SELECTOR);
  // No stats panel (should not happen): bring the counter itself into view instead.
  if (stats) await scrollToStatsAndCounter(stats, el, t);
  else await scrollToCounter(el, t);
  // The scroll is over: now the spent point goes down, with the gold glow around it.
  highlightCounter(el, t);
  await dropHeld(root, t);
  return el;
}

/** The sheet's way out: slides down and fades with its backdrop, then resolves (at once with no motion). */
export async function sheetOut(
  dialog: HTMLElement | null,
  t: ReturnTiming,
): Promise<void> {
  if (!dialog || !t.sheetOutMs) return;
  dialog.style.setProperty("--fx-sheet-out", `${t.sheetOutMs}ms`);
  dialog.classList.add("fx-sheet-out");
  await sleep(t.sheetOutMs);
}

/**
 * The wait after a Use, restarted by every new Use (a debounce): `run` is called once, `waitMs`
 * after the last `restart`, with the value of that last call. `cancel` drops a pending call.
 */
export function restartableWait<T>(run: (value: T, t: ReturnTiming) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    restart(value: T, t: ReturnTiming = currentReturnTiming()) {
      cancel();
      if (!t.waitMs) return run(value, t);
      timer = setTimeout(() => {
        timer = undefined;
        run(value, t);
      }, t.waitMs);
    },
    cancel,
    get pending() {
      return timer !== undefined;
    },
  };
}
