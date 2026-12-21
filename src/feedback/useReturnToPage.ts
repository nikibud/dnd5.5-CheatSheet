// The character page's half of "back to the page after a Use" (#50 rework, returnToPage.ts).
//  - A Use on the page (any tab) that spent a counter (a spell slot, a feature's uses): wait for
//    the card effect (~2 s; another Use starts the wait again), then scroll up to the player stats
//    and make the counter glow.
//  - From the tap until that reveal (full motion only) the spent counter keeps showing its old
//    count (heldCounter.ts); the spend itself is already saved. Leaving the page ends every hold. A cantrip changes no counter but still scrolls up. Uses inside the Tactics card
//    sheet are left to the sheet.
//  - Returns `afterUse` for the Tactics tab: once its sheet has closed (it waited for the effect
//    itself), show the counter's tab, scroll up to the stats and put focus on the counter.
import { useCallback, useLayoutEffect, useRef } from "preact/hooks";
import type { RefObject } from "preact";
import {
  CARD_USED_EVENT,
  type CardUsedDetail,
} from "../character/ResourceTracker.tsx";
import {
  counterFor,
  currentReturnTiming,
  restartableWait,
  revealCounter,
} from "./returnToPage.ts";
import { holdCounter, releaseHeld } from "./heldCounter.ts";

export function useReturnToPage(
  rootRef: RefObject<HTMLElement | null>,
  showTab: (tab: "spells") => void,
) {
  const tab = useRef(showTab);
  tab.current = showTab;

  // On the document (the page's panels may render after this hook's first run); only uses inside
  // `rootRef`. A layout effect: listening from the first paint, so no early tap is missed.
  useLayoutEffect(() => {
    const wait = restartableWait<CardUsedDetail>((used, t) => {
      void revealCounter(document, used, { timing: t });
    });
    const onUsed = (ev: Event) => {
      const e = ev as CustomEvent<CardUsedDetail>;
      if (!(counterFor(e.detail) || e.detail.kind === "cantrip")) return;
      if (!(e.target instanceof Element)) return;
      if (!rootRef.current?.contains(e.target)) return;
      // Full motion: the counter shows its old count until the page has scrolled back to it (on
      // the page or from the Tactics sheet); the spend is already saved.
      const d = e.detail;
      if (
        d.poolKey &&
        d.usedBefore !== undefined &&
        d.usedAfter !== undefined &&
        currentReturnTiming().highlight === "pulse"
      )
        holdCounter(d.poolKey, d.usedBefore, d.usedAfter);
      // Uses inside the Tactics card sheet: the sheet waits, then calls afterUse.
      if (e.target.closest("dialog")) return;
      // Only one scroll, after the last of several quick taps.
      wait.restart(e.detail);
    };
    document.addEventListener(CARD_USED_EVENT, onUsed);
    return () => {
      wait.cancel();
      releaseHeld();
      document.removeEventListener(CARD_USED_EVENT, onUsed);
    };
  }, [rootRef]);

  return useCallback((used: CardUsedDetail, from: HTMLElement | null) => {
    void revealCounter(document, used, {
      showTab: (t) => tab.current(t),
      focus: true,
      fallbackFocus: from,
    });
  }, []);
}
