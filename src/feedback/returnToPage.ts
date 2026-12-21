// Back to the character page after a Use (#50, rework from the PR 56 review): "after a use of a
// card spell … a smooth transition to the player page".
//
// From the Tactics tab's card sheet (a modal <dialog> over the page): the Use glow / sparks play
// on the card, the sheet slides down and fades (~300 ms), the page shows the tab that holds the
// counter that just changed (Spells for a spell slot; the "Uses & rests" panel above the tabs for
// a feature), scrolls smoothly to it if it is off-screen, and the counter glows twice. Focus goes
// to that counter, so a screen reader reads "Level 3 … 1 of 2 left"; with no counter (a cantrip)
// it goes back to the card name that opened the sheet.
//
// On the page itself (a spell card in the Spells tab): after the burst, the page scrolls smoothly
// to the slot row of the level that was spent if that row is off-screen, and the row glows. Focus
// stays on the Use button (another Use stays one tap away).
//
// Reduce motion or Animations off (feedback/prefs.ts): no slide, no fade-in, no smooth scroll (an
// instant jump); with reduce motion the counter still gets a short colour fade, with Animations
// off nothing animates at all. A refused Use fires no CARD_USED_EVENT, so nothing happens.
import type { CardUsedDetail } from "../character/ResourceTracker.tsx";
import { BURST_MS } from "./cardFeedback.ts";
import { canAnimate, prefersReducedMotion } from "./motion.ts";
import { getFeedbackPref } from "./prefs.ts";
import "./return.css";

export interface ReturnTiming {
  /** How long the card's Use effect plays before the sheet closes / the page scrolls. */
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
    waitMs: BURST_MS + 40,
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

export interface RevealOptions {
  /** Shows a tab of the character page without its own jump to the top. */
  showTab?: (tab: "spells") => void;
  /** Focus the counter (after the sheet closed), else `fallbackFocus`. */
  focus?: boolean;
  fallbackFocus?: HTMLElement | null;
  timing?: ReturnTiming;
}

/**
 * Brings the counter that `d` changed into view on the character page `root`: shows its tab,
 * scrolls to it if off-screen, highlights it, and (from the sheet) focuses it.
 * Resolves with the counter, or null when there is none (a cantrip) or it can't be found.
 */
export async function revealCounter(
  root: ParentNode,
  d: CardUsedDetail,
  o: RevealOptions = {},
): Promise<HTMLElement | null> {
  const t = o.timing ?? currentReturnTiming();
  const ref = counterFor(d);
  const giveBack = () => {
    if (o.focus) o.fallbackFocus?.focus();
    return null;
  };
  if (!ref) return giveBack();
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
  await scrollToCounter(el, t);
  highlightCounter(el, t);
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

export const waitForUseEffect = (t: ReturnTiming) =>
  t.waitMs ? sleep(t.waitMs) : Promise.resolve();
