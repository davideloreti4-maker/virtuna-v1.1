/** @vitest-environment happy-dom */
/**
 * The legacy Discover panels never print a note stored as the spoken hook (2026-12-04).
 *
 * 49 of 305 TikTok rows held "(None - inferred from caption)", "[Music Only]" and the like in
 * `spoken_hook`. The outliers card, the teardown detail and a collection's rows printed the column
 * raw, so the note read as the creator's words. Each now falls back as it already did for a missing
 * line: the template, else "Untitled teardown" (card, detail) or "—" (collection row).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OutliersPanel } from "@/components/discover/outliers-panel";
import { TeardownDetailDialog } from "@/components/discover/teardown-detail";
import { CollectionsPanel } from "@/components/discover/collections-panel";
import type { CollectionSummary, CorpusVideo } from "@/lib/discover/corpus-reads";
import { MEASURED_NOTES } from "@/lib/grounding/__tests__/measured-notes";

const mocks = vi.hoisted(() => ({ getTeardownDetail: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/app/actions/discover/teardown", () => ({ getTeardownDetail: mocks.getTeardownDetail }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTeardownDetail.mockResolvedValue({ detail: null });
});

const video = (over: Partial<CorpusVideo> = {}): CorpusVideo => ({
  id: "11111111-1111-4111-8111-111111111111",
  videoUrl: "https://www.tiktok.com/@maker/video/1",
  coverUrl: null,
  handle: "maker",
  spokenHook: "Stop buying protein bars.",
  template: null,
  archetype: null,
  niche: "health-fitness",
  views: 1_240_000,
  platform: "tiktok",
  engagement: 0.04,
  postedAt: "2026-06-01T00:00:00Z",
  multiplier: 11.5,
  baselineLabel: "vs their usual views",
  proven: true,
  extreme: false,
  ...over,
});

const TEMPLATE = "Stop buying [product category].";

/** Everything the panel drew, attribute text included (aria-labels carry the hook too). */
function drawn(container: HTMLElement): string {
  const labels = [...container.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label"));
  return `${container.textContent ?? ""}\n${labels.join("\n")}`;
}

describe("outliers card", () => {
  it.each(MEASURED_NOTES)("a note (%j) is never printed; the card says Untitled teardown", (note) => {
    const { container } = render(
      <OutliersPanel videos={[video({ spokenHook: note })]} query="" refreshedLabel="today" onOpen={vi.fn()} />,
    );
    expect(drawn(container)).not.toContain(note);
    expect(screen.getByText("Untitled teardown")).toBeTruthy();
  });

  it("a note falls back to the template when there is one", () => {
    render(
      <OutliersPanel
        videos={[video({ spokenHook: "[Music Only]", template: TEMPLATE })]}
        query=""
        refreshedLabel="today"
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText(TEMPLATE)).toBeTruthy();
  });

  it("a real line is printed", () => {
    render(<OutliersPanel videos={[video()]} query="" refreshedLabel="today" onOpen={vi.fn()} />);
    expect(screen.getByText("Stop buying protein bars.")).toBeTruthy();
  });

  it.each(MEASURED_NOTES)("Remix opens the brief sheet without the note (%j)", async (note) => {
    render(<OutliersPanel videos={[video({ spokenHook: note })]} query="" refreshedLabel="today" onOpen={vi.fn()} />);
    // The card's Remix is the hover-only duplicate, hidden from assistive tech (so it has no
    // accessible name to query by); it still opens the sheet.
    await userEvent.click(screen.getByText("Remix").closest("button")!);
    const sheet = await screen.findByRole("dialog");
    expect(drawn(sheet)).not.toContain(note);
  });

  it("searching a note's words does not find the video by its note", () => {
    const { container } = render(
      <OutliersPanel videos={[video({ spokenHook: "[Music Only]" })]} query="music" refreshedLabel="today" onOpen={vi.fn()} />,
    );
    expect(drawn(container)).not.toContain("Untitled teardown");
  });
});

describe("teardown detail", () => {
  // The detail fetch settles before asserting, so its state update lands inside the test.
  const settled = () => screen.findByText(/couldn't load the teardown/i);

  it.each(MEASURED_NOTES)("a note (%j) is never the heading", async (note) => {
    render(<TeardownDetailDialog video={video({ spokenHook: note })} onClose={vi.fn()} />);
    await settled();
    const dialog = screen.getByRole("dialog");
    expect(drawn(dialog)).not.toContain(note);
    expect(within(dialog).getByText("Untitled teardown")).toBeTruthy();
  });

  it("a note falls back to the template", async () => {
    render(<TeardownDetailDialog video={video({ spokenHook: "[Music Only]", template: TEMPLATE })} onClose={vi.fn()} />);
    await settled();
    expect(drawn(screen.getByRole("dialog"))).not.toContain("[Music Only]");
  });
});

describe("a collection's rows", () => {
  const COLLECTION: CollectionSummary = {
    slug: "myth-swap",
    name: "Myth swap",
    category: "formats",
    subcategory: null,
    itemIds: [video().id],
    provenCount: 1,
    coverUrls: [],
  };

  async function openCollection(v: CorpusVideo): Promise<HTMLElement> {
    const { container } = render(
      <CollectionsPanel collections={[COLLECTION]} teardowns={{ [v.id]: v }} query="" onOpen={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /myth swap/i }));
    return container;
  }

  it.each(MEASURED_NOTES)("a note (%j) is never printed or announced", async (note) => {
    const container = await openCollection(video({ spokenHook: note }));
    expect(drawn(container)).not.toContain(note);
    expect(screen.getByRole("button", { name: "Open teardown: untitled" })).toBeTruthy();
  });

  it.each(MEASURED_NOTES)("Remix opens the brief sheet without the note (%j)", async (note) => {
    await openCollection(video({ spokenHook: note }));
    await userEvent.click(screen.getByRole("button", { name: /^remix/i }));
    const sheet = await screen.findByRole("dialog");
    expect(drawn(sheet)).not.toContain(note);
  });

  it("a real line is printed when there is no template", async () => {
    await openCollection(video());
    expect(screen.getByText("Stop buying protein bars.")).toBeTruthy();
  });
});
