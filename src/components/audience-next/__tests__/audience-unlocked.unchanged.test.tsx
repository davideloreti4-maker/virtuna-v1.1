/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { cleanup, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ─────────────────────────────────────────────────────────────────────────────
// Without `locked` (absent or null), the audience page must render exactly as it did before the funnel's reveal
// gave it a locked mode (Task 15, spec 2026-12-07 handle-first §1 screen 5).
//
// The snapshots were recorded BEFORE `audience-screen.tsx` and `audience-next.tsx` were touched: every made-up
// page of the dev preview through the real model, the screen alone and inside its container (More, the identity
// row's Read again), as the markup a browser gets. Each holds the markup's SHA-256 (every byte) and the markup to
// read a difference in, its long drawing paths (the ring's dots) cut to their length. React's generated ids are
// numbered per process, so they are read as a placeholder. If one fails, the unlocked page changed. Update only when
// the unlocked page is MEANT to change, never in a funnel commit.
// ─────────────────────────────────────────────────────────────────────────────

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience" }));

import { DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import { ToastProvider } from "@/components/ui/toast";
import { useShellStore } from "@/stores/shell-store";

import { AudienceNext } from "../audience-next";
import { AudienceScreen } from "../audience-screen";

afterEach(() => {
  cleanup();
  useShellStore.setState({ pushedTitle: "" });
});

/** React's `useId` values (`_r_1g_`; `«r1g»` and `:r1g:` in older Reacts) depend on how many ids this process made before. */
function markup(el: Element): { sha256: string; markup: string } {
  const exact = el.innerHTML.replace(/_r_[0-9a-z]+_|«r[0-9a-z]+»|:r[0-9a-z]+:/g, "<id>");
  return {
    sha256: createHash("sha256").update(exact).digest("hex"),
    markup: exact.replace(/ d="([^"]{120,})"/g, (_all, d: string) => ` d="<${d.length} characters>"`),
  };
}

const NAMES = Object.keys(DEV_PAGES) as (keyof typeof DEV_PAGES)[];
const noop = () => {};

function screenMarkup(name: keyof typeof DEV_PAGES, extra: Record<string, unknown>) {
  const { page, pushed } = DEV_PAGES[name];
  const { container } = render(
    <AudienceScreen state={{ kind: "audience", page }} pushed={pushed} focus={null} onPickGroup={noop} onTry={noop} onIdeas={noop} onRetry={noop} {...extra} />,
  );
  const out = markup(container);
  cleanup();
  return out;
}

function containerMarkup(name: keyof typeof DEV_PAGES, extra: Record<string, unknown>) {
  const { page, pushed } = DEV_PAGES[name];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AudienceNext read={{ kind: "audience", pushed, page }} {...extra} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  const out = markup(container);
  cleanup();
  return out;
}

describe("no lock: the audience page exactly as before", () => {
  it.each(NAMES)("the screen, %s", (name) => {
    const absent = screenMarkup(name, {});
    expect(absent).toMatchSnapshot();
    expect(screenMarkup(name, { locked: null })).toEqual(absent);
  });

  it.each(["own", "not-default", "described"] as const)("the container, %s", (name) => {
    const absent = containerMarkup(name, {});
    expect(absent).toMatchSnapshot();
    expect(containerMarkup(name, { locked: null })).toEqual(absent);
  });
});
