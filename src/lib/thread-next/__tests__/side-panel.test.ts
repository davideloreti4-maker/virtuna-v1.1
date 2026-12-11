import { afterEach, describe, expect, it, vi } from "vitest";

import { ORPHAN_MS, PANEL_FIT, createPanelStore, panelFits, panelWidth, type PanelOwner } from "@/lib/thread-next/side-panel";

/** A sheet as the store sees it: its key and a close that records it was told. */
function sheet(key: string): PanelOwner & { closed: number } {
  const owner = {
    key,
    closed: 0,
    close() {
      owner.closed += 1;
    },
  };
  return owner;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the side panel's sizes (spec PR P rules 2-3)", () => {
  it("docks from a main area 960 wide; 959 keeps the dialog", () => {
    expect(PANEL_FIT).toBe(960);
    expect(panelFits(960)).toBe(true);
    expect(panelFits(959)).toBe(false);
  });

  it("half the main area by default (1440 window: 1192 main → 596)", () => {
    expect(panelWidth(1192, null)).toBe(596);
    expect(panelWidth(1032, null)).toBe(516);
  });

  it("never under 380 nor over 720", () => {
    expect(panelWidth(1800, null)).toBe(720);
    expect(panelWidth(1800, 2000)).toBe(720);
    expect(panelWidth(1192, 100)).toBe(380);
  });

  it("always leaves the thread column 420", () => {
    expect(panelWidth(960, null)).toBe(480);
    expect(panelWidth(960, 700)).toBe(540);
    expect(panelWidth(1100, 720)).toBe(680);
  });
});

describe("the side panel's store: one detail at a time", () => {
  it("a claim shows it and asks for the focus; closing hides it", () => {
    const store = createPanelStore();
    const heard = vi.fn();
    store.subscribe(heard);
    const a = sheet("Hook one");
    const claim = store.claim(a);
    expect(store.shown()).toBe(true);
    expect(claim.focus).toBe(true);
    claim.release("closed", true);
    expect(store.shown()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(a.closed).toBe(0);
  });

  it("a second detail takes its place and the first is told to close", () => {
    const store = createPanelStore();
    const a = sheet("Hook one");
    const b = sheet("Hook two");
    const first = store.claim(a);
    store.claim(b);
    expect(a.closed).toBe(1);
    expect(b.closed).toBe(0);
    // The first's own release, once its caller has closed it, leaves the second in place.
    first.release("closed", false);
    expect(store.shown()).toBe(true);
  });

  it("closeAll (a thread switch) closes what is in it", () => {
    const store = createPanelStore();
    const a = sheet("Hook one");
    store.claim(a);
    store.closeAll();
    expect(a.closed).toBe(1);
    expect(store.shown()).toBe(false);
  });
});

describe("the side panel's store: the fold (a sheet that leaves while open is taken up again)", () => {
  it("left while open: the frame stays, the key waits; the next copy takes it up, once, with the focus it had", () => {
    const store = createPanelStore();
    const claim = store.claim(sheet("Hook two"));
    claim.release("left", true);
    expect(store.shown()).toBe(true);
    expect(store.adopt(["Hook one", "Hook two", "Hook three"])).toBe(1);
    // Taken: a second part with the same key does not open it too.
    expect(store.adopt(["Hook two"])).toBe(-1);
    const again = store.claim(sheet("Hook two"));
    expect(again.focus).toBe(true);
    expect(store.shown()).toBe(true);
  });

  it("taken up without the focus when the focus was elsewhere", () => {
    const store = createPanelStore();
    store.claim(sheet("How to film it")).release("left", false);
    expect(store.adopt(["How to film it"])).toBe(0);
    expect(store.claim(sheet("How to film it")).focus).toBe(false);
  });

  it("a key nobody takes up closes the panel after ORPHAN_MS", () => {
    vi.useFakeTimers();
    const store = createPanelStore();
    store.claim(sheet("Hook one")).release("left", false);
    expect(store.adopt(["Something else"])).toBe(-1);
    expect(store.shown()).toBe(true);
    vi.advanceTimersByTime(ORPHAN_MS);
    expect(store.shown()).toBe(false);
    expect(store.adopt(["Hook one"])).toBe(-1);
  });

  it("closed (not left): nothing to take up", () => {
    const store = createPanelStore();
    store.claim(sheet("Hook one")).release("closed", false);
    expect(store.adopt(["Hook one"])).toBe(-1);
  });

  it("closeAll forgets a key left behind (a thread switch never re-opens a detail in the next thread)", () => {
    const store = createPanelStore();
    store.claim(sheet("Hook one")).release("left", true);
    store.closeAll();
    expect(store.shown()).toBe(false);
    expect(store.adopt(["Hook one"])).toBe(-1);
  });
});
