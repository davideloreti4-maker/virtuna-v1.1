/** @vitest-environment happy-dom */

/**
 * The remix pointer in the thread, with the remix page on (polish round 1, owner 2026-12-11; final review I2):
 * its line's test is the thread's (`RemixPart`'s `hookOf`), and its Open waits while any test in the thread is
 * queued or running (`busy`), as the thread's result links do: leaving the thread drops every test in it.
 *
 * Real turns, real cards, the real `TextSimProvider` holding the seal map as the composer does. The one stand-in
 * is the network: a `fetch` whose every call waits until the test answers it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/flags/remix-page", () => ({ REMIX_PAGE_ENABLED: true }));

import { ThreadTurn } from "@/components/thread/thread-turn";
import type { WireSimSealMap } from "@/lib/onboarding/verdict-seal";
import { resetLanding } from "@/lib/thread-next/landing";

import { TextSimProvider } from "../text-sim";
import { MEAL_PREP_HOOKS, REMIX_FILMED, population, runHeader } from "./fixtures/answers";

interface Call {
  url: string;
  body: Record<string, unknown> | null;
  resolve: (r: Response) => void;
}
let calls: Call[] = [];

beforeEach(() => {
  resetLanding();
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise<Response>((resolve) => {
          calls.push({ url: String(url), body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null, resolve });
        }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const reacts = () => calls.filter((c) => c.url.includes("/api/tools/react"));
/** The `react` route's 200 body with a population at `stopPct`. */
const reacted = (stopPct: number) =>
  new Response(JSON.stringify({ fraction: "6/10 stop", scrollQuote: "", personas: [], population: population(stopPct), slice: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
/** Let any stray continuation run. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

function Seals({ children }: { children: React.ReactNode }) {
  const [seals, setSeals] = useState<WireSimSealMap>({});
  return (
    <TextSimProvider seals={seals} onSealed={(key, seal) => setSeals((m) => ({ ...m, [key]: seal }))}>
      {children}
    </TextSimProvider>
  );
}

/** A hook pack and a remix in ONE provider, as two turns of one thread. */
function renderThread() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Seals>
        <ThreadTurn userTurn="3 hooks" blocks={[runHeader("hooks"), ...MEAL_PREP_HOOKS]} />
        <ThreadTurn userTurn="Remix @creator_one’s video" blocks={[runHeader("remix"), REMIX_FILMED]} />
      </Seals>
    </QueryClientProvider>,
  );
}

const HREF = "/remix/bp-fixture-01?v=1";
const NAME = "Open remix of @creator_one";

describe("the remix pointer in the thread", () => {
  it("Open is a link at rest; a disabled button while another turn's tests run or wait; a link again once they are done", async () => {
    renderThread();
    expect(screen.getByRole("link", { name: NAME })).toHaveAttribute("href", HREF);

    fireEvent.click(screen.getByRole("button", { name: "Test all 3" }));
    await settle();
    expect(screen.queryByRole("link", { name: NAME })).toBeNull();
    const waiting = screen.getByRole("button", { name: NAME });
    expect(waiting).toBeDisabled();
    expect(waiting).toHaveTextContent(/^Open$/);

    await act(async () => reacts()[0]!.resolve(reacted(30)));
    await waitFor(() => expect(reacts()).toHaveLength(2));
    await act(async () => reacts()[1]!.resolve(reacted(22)));
    await waitFor(() => expect(reacts()).toHaveLength(3));
    // The last one runs, nothing waits behind it: still busy, Open still waits.
    await settle();
    expect(screen.getByRole("button", { name: NAME })).toBeDisabled();

    await act(async () => reacts()[2]!.resolve(reacted(45)));
    expect(await screen.findByRole("link", { name: NAME })).toHaveAttribute("href", HREF);
  });

  it("its own 'Test the hook' tests this remix's hook through the thread, and its Open waits until the number lands", async () => {
    renderThread();
    fireEvent.click(screen.getByRole("button", { name: `Test the hook: ${REMIX_FILMED.props.adaptedHook}` }));
    await settle();
    expect(reacts().map((c) => c.body?.text)).toEqual([REMIX_FILMED.props.adaptedHook]);
    expect(screen.getByRole("button", { name: NAME })).toBeDisabled();

    await act(async () => reacts()[0]!.resolve(reacted(41)));
    expect(await screen.findByRole("link", { name: NAME })).toHaveAttribute("href", HREF);
    expect(document.querySelector('[data-part="hook-test"]')).toHaveTextContent(/^\d+%would stop to watch$/);
  });
});
