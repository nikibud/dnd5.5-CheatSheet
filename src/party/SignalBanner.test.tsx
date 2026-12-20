// #37: "No signal · changes will sync" — shown when offline or not yet synced (after a short
// delay, so a normal write never flashes it), gone once online and synced, never outside a party.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/preact";
import type { PartyClient } from "./index";
import type { CharacterRecord } from "../character/schema";

const state = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("./index", () => ({ partyEnabled: true, loadParty: state.load }));

import {
  NO_SIGNAL,
  OFFLINE_DELAY_MS,
  PartySignal,
  SignalBanner,
  UNSYNCED_DELAY_MS,
} from "./SignalBanner";
import { PartyJoinPanel } from "./PartyJoinPanel";
import { fullRecord } from "../character/testRecord";
import { numbersFromRecord } from "./fromRecord";

type Snap = { value: unknown; fromCache: boolean; pending: boolean };

const setOnline = (v: boolean) => {
  Object.defineProperty(navigator, "onLine", { value: v, configurable: true });
  act(() => void window.dispatchEvent(new Event(v ? "online" : "offline")));
};
const shown = () => screen.queryByText(NO_SIGNAL) !== null;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.defineProperty(navigator, "onLine", {
    value: true,
    configurable: true,
  });
});

describe("SignalBanner", () => {
  beforeEach(() => vi.useFakeTimers());

  it("is an empty polite live region while online and synced", () => {
    render(<SignalBanner />);
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("");
    expect(document.documentElement.classList.contains("signal-lost")).toBe(
      false,
    );
  });

  it("shows within a few seconds of going offline, hides at once when back online and synced", () => {
    render(<SignalBanner />);
    setOnline(false);
    wait(OFFLINE_DELAY_MS - 1);
    expect(shown()).toBe(false);
    wait(1);
    expect(screen.getByRole("status").textContent).toContain(
      "No signal · changes will sync",
    );
    expect(document.documentElement.classList.contains("signal-lost")).toBe(
      true,
    );
    setOnline(true);
    wait(0);
    expect(shown()).toBe(false);
    expect(document.documentElement.classList.contains("signal-lost")).toBe(
      false,
    );
  });

  it("a short blip or a normal write (pending for a moment) shows nothing", () => {
    const { rerender } = render(<SignalBanner unsynced />);
    wait(UNSYNCED_DELAY_MS - 100);
    rerender(<SignalBanner unsynced={false} />);
    wait(UNSYNCED_DELAY_MS);
    expect(shown()).toBe(false);
    setOnline(false);
    wait(OFFLINE_DELAY_MS / 2);
    setOnline(true);
    wait(OFFLINE_DELAY_MS);
    expect(shown()).toBe(false);
  });

  it("online but changes not confirmed by the server: shows, then hides once synced", () => {
    const { rerender } = render(<SignalBanner unsynced />);
    wait(UNSYNCED_DELAY_MS);
    expect(shown()).toBe(true);
    // Back offline → online, still unsynced: stays.
    setOnline(false);
    setOnline(true);
    wait(UNSYNCED_DELAY_MS);
    expect(shown()).toBe(true);
    rerender(<SignalBanner unsynced={false} />);
    expect(shown()).toBe(false);
  });
});

describe("PartySignal (party table)", () => {
  it("watches the party and its members; unsynced on either shows the banner", () => {
    vi.useFakeTimers();
    const party: ((s: Snap) => void)[] = [];
    const members: ((s: Snap) => void)[] = [];
    const unsub = vi.fn();
    const api = {
      watchParty: vi.fn(
        (_d, _p, cb: (s: Snap) => void) => (party.push(cb), unsub),
      ),
      watchMembers: vi.fn(
        (_d, _p, cb: (s: Snap) => void) => (members.push(cb), unsub),
      ),
    };
    const { unmount } = render(
      <PartySignal
        client={{ db: {}, uid: "u", api } as unknown as PartyClient}
        partyId="p1"
      />,
    );
    expect(api.watchParty).toHaveBeenCalledWith(
      {},
      "p1",
      expect.any(Function),
      expect.any(Function),
    );
    act(() => party[0]({ value: {}, pending: false, fromCache: false }));
    act(() => members[0]({ value: [], pending: true, fromCache: false }));
    wait(UNSYNCED_DELAY_MS);
    expect(shown()).toBe(true);
    act(() => members[0]({ value: [], pending: false, fromCache: false }));
    expect(shown()).toBe(false);
    act(() => party[0]({ value: {}, pending: false, fromCache: true }));
    wait(UNSYNCED_DELAY_MS);
    expect(shown()).toBe(true);
    act(() => unmount());
    expect(unsub).toHaveBeenCalledTimes(2);
  });
});

describe("character page (PartyJoinPanel)", () => {
  function setup() {
    const listeners = { member: null as null | ((s: Snap) => void) };
    const api = {
      patchNumbers: vi.fn().mockResolvedValue(undefined),
      watchMember: vi.fn((_db, _p, _c, onChange: (s: Snap) => void) => {
        listeners.member = onChange;
        return () => {};
      }),
      watchParty: vi.fn(() => () => {}),
    };
    state.load.mockResolvedValue({
      db: {},
      uid: "u1",
      api,
    } as unknown as PartyClient);
    return listeners;
  }

  it("outside a party: no banner, even offline", async () => {
    setup();
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    });
    render(<PartyJoinPanel record={fullRecord()} onChange={() => {}} />);
    await new Promise((r) => setTimeout(r, OFFLINE_DELAY_MS + 100));
    expect(shown()).toBe(false);
    expect(screen.getByRole("button", { name: "Join party" })).toBeTruthy();
  });

  it("in a party: the member listener’s pending writes show it, the server’s confirmation hides it", async () => {
    const listeners = setup();
    const r: CharacterRecord = {
      ...fullRecord(),
      party: {
        partyId: "party-1",
        name: "Friday group",
        joinedAt: "2026-12-20T19:00:00.000Z",
      },
    };
    r.party!.synced = numbersFromRecord(r);
    render(<PartyJoinPanel record={r} onChange={() => {}} />);
    await waitFor(() => expect(listeners.member).not.toBeNull());
    vi.useFakeTimers();
    act(() =>
      listeners.member!({
        value: { numbers: r.party!.synced },
        pending: true,
        fromCache: true,
      }),
    );
    wait(UNSYNCED_DELAY_MS);
    expect(shown()).toBe(true);
    act(() =>
      listeners.member!({
        value: { numbers: r.party!.synced },
        pending: false,
        fromCache: false,
      }),
    );
    expect(shown()).toBe(false);
    // Airplane mode: shown within a few seconds, whatever the listener says.
    setOnline(false);
    wait(OFFLINE_DELAY_MS);
    expect(shown()).toBe(true);
  });
});
