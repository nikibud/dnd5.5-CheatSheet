// "No signal · changes will sync" (F8, #37): a small banner at the top of the screen while in a
// party, when the device is offline or has changes the server hasn't confirmed yet. It goes
// away once online and everything is synced. It never blocks anything: party features keep
// working offline (Firestore keeps the writes and sends them when the signal returns).
//
// Two signals:
// - navigator.onLine + the window online/offline events (airplane mode, at once). onLine=false
//   is reliable; onLine=true doesn't prove there is internet (MDN), so…
// - the listener snapshots' metadata: hasPendingWrites (local writes not yet committed) and
//   fromCache (not yet confirmed by the server). With includeMetadataChanges, Firestore sends
//   another snapshot when they turn false.
// Character page: PartyJoinPanel passes `unsynced` from its existing watchMember listener (no
// second listener). Party table: <PartySignal> listens to the party and its members (the same
// queries the screen already listens to, so the SDK shares them).
// No Firebase import (types only): the SDK stays lazy.
import { useEffect, useState } from "preact/hooks";
import type { PartyClient } from "./index";
import "./signal.css";

/** Exactly the wording of the spec. */
export const NO_SIGNAL = "No signal · changes will sync";
/** Offline: show after this long (ignores a blip). */
export const OFFLINE_DELAY_MS = 1000;
/** Online but not yet synced: every write is pending for a moment, so only a lasting one counts. */
export const UNSYNCED_DELAY_MS = 3000;

const onLine = () =>
  typeof navigator === "undefined" || navigator.onLine !== false;

/** navigator.onLine, kept up to date by the online/offline events. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(onLine);
  useEffect(() => {
    const update = () => setOnline(onLine());
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/** True once offline / unsynced has lasted its delay; false as soon as online and synced. */
export function useSignalLost(unsynced: boolean): boolean {
  const online = useOnline();
  const [lost, setLost] = useState(false);
  const delay = !online
    ? OFFLINE_DELAY_MS
    : unsynced
      ? UNSYNCED_DELAY_MS
      : null;
  useEffect(() => {
    if (delay === null) {
      setLost(false);
      return;
    }
    const t = setTimeout(() => setLost(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return lost;
}

/**
 * The banner. Render it only while in a party. The live region is always there (empty when
 * hidden) so screen readers announce the text when it appears; while shown, the page moves
 * down by the banner's height so it covers no buttons.
 */
export function SignalBanner({ unsynced = false }: { unsynced?: boolean }) {
  const lost = useSignalLost(unsynced);
  useEffect(() => {
    if (!lost) return;
    const html = document.documentElement;
    html.classList.add("signal-lost");
    return () => html.classList.remove("signal-lost");
  }, [lost]);
  return (
    <p
      class={lost ? "signal-banner signal-banner--shown" : "signal-banner"}
      role="status"
      aria-live="polite"
    >
      {lost && (
        <>
          <span class="signal-banner-icon" aria-hidden="true">
            ⚠
          </span>{" "}
          {NO_SIGNAL}
        </>
      )}
    </p>
  );
}

/** The party table screen: watches the party and its members for unsynced changes. */
export function PartySignal({
  client,
  partyId,
}: {
  client: PartyClient;
  partyId: string;
}) {
  const { db, api } = client;
  const [party, setParty] = useState(false);
  const [members, setMembers] = useState(false);
  useEffect(() => {
    const unsubs = [
      api.watchParty(
        db,
        partyId,
        (s) => setParty(s.pending || s.fromCache),
        () => setParty(false),
      ),
      api.watchMembers(
        db,
        partyId,
        (s) => setMembers(s.pending || s.fromCache),
        () => setMembers(false),
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [db, partyId]);
  return <SignalBanner unsynced={party || members} />;
}
