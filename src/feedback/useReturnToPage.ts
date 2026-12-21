// The character page's half of "back to the page after a Use" (#50 rework, returnToPage.ts).
//  - A spell Use on the page (Spells tab): after the burst, scroll to that level's slot row if it
//    is off-screen, and make it glow. Uses inside the Tactics card sheet are left to the sheet.
//  - Returns `afterUse` for the Tactics tab: once its sheet has closed, show the counter that
//    changed (switching to the Spells tab for a slot) and put focus on it.
import { useCallback, useLayoutEffect, useRef } from "preact/hooks";
import type { RefObject } from "preact";
import {
  CARD_USED_EVENT,
  type CardUsedDetail,
} from "../character/ResourceTracker.tsx";
import {
  currentReturnTiming,
  revealCounter,
  waitForUseEffect,
} from "./returnToPage.ts";

export function useReturnToPage(
  rootRef: RefObject<HTMLElement | null>,
  showTab: (tab: "spells") => void,
) {
  const tab = useRef(showTab);
  tab.current = showTab;

  // On the document (the page's panels may render after this hook's first run); only uses inside
  // `rootRef`. A layout effect: listening from the first paint, so no early tap is missed.
  useLayoutEffect(() => {
    let latest = 0;
    const onUsed = (ev: Event) => {
      const e = ev as CustomEvent<CardUsedDetail>;
      if (e.detail.kind !== "spell" || !(e.target instanceof Element)) return;
      if (!rootRef.current?.contains(e.target) || e.target.closest("dialog"))
        return;
      const mine = ++latest;
      const t = currentReturnTiming();
      // Only the last of several quick taps scrolls.
      void waitForUseEffect(t).then(() => {
        if (mine === latest)
          void revealCounter(document, e.detail, { timing: t });
      });
    };
    document.addEventListener(CARD_USED_EVENT, onUsed);
    return () => {
      latest++;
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
