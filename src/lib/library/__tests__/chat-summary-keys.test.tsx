/** @vitest-environment happy-dom */

/**
 * The Library's seal keys, held to the thread's (plan 2026-11-23-library).
 *
 * `chat-summary.ts` repeats the thread's key rules because they live inside client components
 * (`pack-sheet.tsx`: `PackSheet` for a pack row, whose link is its sheet's "Full breakdown";
 * `thread-turn-next.tsx`: `openerOf` for a script, `RemixPart` for a remix hook) and are not exported. This renders the REAL thread turn with every seal stored under the key
 * `piecesOf` computes for its card. Each card must then show that seal's number and link to the same
 * result page the Library would build (`textResultHref(thread, sealHashOf(key), as)`). A script's
 * opening and a remix hook link from the card; a hook or idea row does not (its number is a chip), so its
 * link is read from the row's details sheet ("Full breakdown"). A rule that drifts on either side fails here.
 *
 * Real components and providers throughout (the turn, the cards, `TextSimProvider` holding the seal
 * map as the composer does). The one stand-in is `fetch`, which nothing here should call.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ThreadTurnNext } from "@/components/thread-next/thread-turn-next";
import { TextSimProvider } from "@/components/thread-next/text-sim";
import {
  IDEAS_4,
  IDEA_SHEET,
  MEAL_PREP_HOOKS,
  REMIX_CAMERA,
  SCRIPT_AI,
  hook,
  population,
  remix,
  runHeader,
  script,
} from "@/components/thread-next/__tests__/fixtures/answers";
import { textResultHref } from "@/lib/result/text-result";
import { ThreadIdContext } from "@/lib/save-provenance-context";
import { sealHashOf } from "@/lib/thread-next/seal-hash";
import type { SimSealMap } from "@/lib/threads/sim-seals";
import { piecesOf, type Piece } from "../chat-summary";

const THREAD = "00000000-0000-4000-8000-000000000001";

let fetchCalls = 0;
beforeEach(() => {
  fetchCalls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      // The saved-items list (`/api/saved`) is the one read a card may make: the script's, remix's and
      // account read's Save (loading audit 2026-12-05) asks whether it is saved, as the sheets' Save does.
      // Every other request would mean a number was fetched instead of read from the seals.
      if (!String(input).startsWith("/api/saved")) fetchCalls += 1;
      return new Promise<Response>(() => {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type TextPiece = Exclude<Piece, { kind: "video" }>;

/** A seal at every piece's key, numbered 11, 12, 13… in piece order. */
function sealsAtKeys(pieces: readonly TextPiece[]): SimSealMap {
  return Object.fromEntries(
    pieces.map((p, i) => [p.key, { pct: 70, band: null, at: "2026-11-21T10:00:00Z", population: population(11 + i) }]),
  );
}

function renderTurn(blocks: unknown[], seals: SimSealMap, threadId: string | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThreadIdContext.Provider value={threadId}>
        <TextSimProvider seals={seals} onSealed={() => {}}>
          <ThreadTurnNext userTurn="a request" blocks={blocks} />
        </TextSimProvider>
      </ThreadIdContext.Provider>
    </QueryClientProvider>,
  );
}

// The thread's one result-link name, a script's opening and a remix hook alike: the number first (WCAG 2.5.3,
// controller ruling 2026-12-07; final review F2): "41% would stop to watch: open the result for …".
const resultHrefs = () =>
  screen.queryAllByRole("link", { name: /^\d+% would stop to watch: open the result for / }).map((a) => a.getAttribute("href"));

/**
 * A hook or idea row's result link, from its details sheet (skills UI Task 4a: the row's number is a chip,
 * not a link). Each row in turn: open it, wait for "Full breakdown" (its key is hashed async), read the
 * href, close with Escape. No batch runs here, so the sheet does not withhold the link (Task 7b).
 */
async function sheetHrefs(): Promise<Array<string | null>> {
  const hrefs: Array<string | null> = [];
  const rows = screen.queryAllByRole("button", { name: /^Open: / });
  for (const row of rows) {
    fireEvent.click(row);
    const dialog = await screen.findByRole("dialog");
    const link = await within(dialog).findByRole("link", { name: "Full breakdown" });
    hrefs.push(link.getAttribute("href"));
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  return hrefs;
}

/** Every kind of card the thread draws a gauge on, with the edge cases of each key rule. */
const TURNS: Array<[string, unknown[]]> = [
  ["a hook pack (one line padded with spaces)", [runHeader("hooks"), ...MEAL_PREP_HOOKS, hook("   A padded hook line.  ", { rank: 4 })]],
  // The packs above store `seedHook` equal to the line or title, so they cannot tell the two keys apart.
  // These two can: the card's text and its `seedHook` differ.
  [
    "a hook whose seedHook differs from its line",
    [runHeader("hooks"), hook("The line the card shows.", { seedHook: "The seed line the simulator first reacted to." })],
  ],
  ["an idea pack", [runHeader("ideas"), ...IDEAS_4]],
  // Its own turn: it shares its title with IDEAS_4[1].
  ["an idea whose seedHook differs from its title (IDEA_SHEET)", [runHeader("ideas"), IDEA_SHEET]],
  [
    "scripts: a seed equal to the first beat, a seed that differs from it, and none (the first beat)",
    [runHeader("script"), SCRIPT_AI, script(undefined, { openingBeatSeed: "A seed line that is not the first beat." }), script(undefined, { openingBeatSeed: "" })],
  ],
  // A remix run is one card with a pager (one remix shown at a time), so each remix gets its own turn.
  ["a remix", [runHeader("remix"), REMIX_CAMERA]],
  ["a remix whose hook is padded with spaces", [runHeader("remix"), remix("  Another adapted hook ")]],
];

describe("the Library finds a card's seal under the key the thread looks up", () => {
  for (const [name, blocks] of TURNS) {
    it(`${name}: every card shows the number sealed under the Library's key`, () => {
      const all = piecesOf([blocks]);
      expect(all.length).toBeGreaterThan(0);
      expect(all.every((p) => p.kind !== "video" && p.key.length > 0)).toBe(true);
      const pieces = all as TextPiece[];
      renderTurn(blocks, sealsAtKeys(pieces), null);
      pieces.forEach((_, i) => {
        expect(screen.getByRole("img", { name: `${11 + i}% would stop to watch` })).toBeInTheDocument();
      });
      expect(fetchCalls).toBe(0);
    });

    it(`${name}: every card links to the result page the Library would build`, async () => {
      const pieces = piecesOf([blocks]) as TextPiece[];
      const expected = await Promise.all(pieces.map(async (p) => textResultHref(THREAD, await sealHashOf(p.key), p.as)));
      renderTurn(blocks, sealsAtKeys(pieces), THREAD);
      // Both sources on every turn: a pack's rows link from their sheets, a script's opening and a remix
      // hook from the card. Neither is chosen by `piecesOf`, so a drifted piece kind cannot skip one.
      const fromSheets = await sheetHrefs();
      const all = () => [...fromSheets, ...resultHrefs()];
      await waitFor(() => expect(all()).toHaveLength(pieces.length));
      expect(all().sort()).toEqual([...expected].sort());
    });
  }
});
