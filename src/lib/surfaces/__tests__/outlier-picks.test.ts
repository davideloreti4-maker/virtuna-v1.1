/**
 * The carousel's daily six from the collection (owner 2026-11-26): which rows qualify, what a card
 * says, and that the day — not the viewer — decides the set. Real selection code, plain rows.
 */

import { describe, expect, it } from "vitest";

import type { SharedMatchRow } from "@/lib/grounding/corpus";
import { PICK_COUNT, dailyOutlierPicks, isPickable } from "../outlier-picks";

const DURABLE = "https://x.supabase.co/storage/v1/object/public/covers/corpus/tiktok/1.jpg";
const ARCHETYPES = ["question", "bold_claim", "story", "list", "contrarian", "pov"];

let seq = 0;
function row(over: Partial<SharedMatchRow> = {}): SharedMatchRow {
  const n = seq++;
  return {
    id: `row-${n}`,
    similarity: 0,
    platform: "tiktok",
    platform_video_id: `v${n}`,
    video_url: `https://www.tiktok.com/@h/video/${n}`,
    cover_url: DURABLE,
    creator_handle: " creator ",
    source_pool: "curated",
    trust_weight: 1.5,
    views: 1_250_000,
    follower_count: null,
    outlier_multiplier: 7.5,
    // A curated row's basis: the card's "N× usual" is true of it (owner 2026-12-04).
    baseline_label: "vs their usual views",
    engagement_rate: null,
    posted_at: null,
    proof_captured_at: null,
    niche: null,
    hook_archetype: ARCHETYPES[n % ARCHETYPES.length]!,
    format: null,
    visual_hook: null,
    editing_style: null,
    spoken_hook: ` Line ${n} `,
    hook_template: "madlib [x]",
    hook_source: null,
    idea: null,
    template: null,
    why_it_works: null,
    hook_techniques: null,
    ...over,
  } as SharedMatchRow;
}

describe("isPickable", () => {
  it("a TikTok outlier with a durable still, a >3× receipt, a handle, a spoken hook and a link", () => {
    expect(isPickable(row())).toBe(true);
  });

  it("a spoken line that merely mentions 'none' or holds brackets later is still a hook", () => {
    expect(isPickable(row({ spoken_hook: "None of my friends believed this (until now)" }))).toBe(true);
  });

  it.each<[string, Partial<SharedMatchRow>]>([
    ["Instagram (Remix fetches TikTok only)", { platform: "instagram", video_url: "https://www.instagram.com/reel/x" }],
    ["no link to remix", { video_url: null }],
    ["a template but no spoken hook", { spoken_hook: "  " }],
    ["a receipt of 3× or less", { outlier_multiplier: 3 }],
    ["a still that is not rehosted", { cover_url: "https://p16.tiktokcdn.com/x.jpg" }],
    ["no handle", { creator_handle: null }],
    // Seen live on Home 2026-12-04: the decode's note where no line was spoken, shown as a hook.
    ["a placeholder for a hook nobody spoke (parenthesised)", { spoken_hook: "(None - inferred from visual text overlay)" }],
    ["a placeholder for a hook nobody spoke (bracketed)", { spoken_hook: "[no speech]" }],
    ["a bare 'None'", { spoken_hook: "None" }],
    ["a bare 'N/A'", { spoken_hook: " n/a " }],
    // Seen live 2026-12-04, after the first fix: a template's slots stored as the spoken line.
    ["a template with a slot in it", { spoken_hook: "My [authority figure] thought [$ amount] was enough" }],
    ["a template with one slot at the end", { spoken_hook: "Hi, I'm Ryan, and I brought the [Flavor Profile]" }],
  ])("not %s", (_, over) => {
    expect(isPickable(row(over))).toBe(false);
  });

  // The extractor wrote a note where a video has no spoken line; the carousel printed one word for
  // word on Home ("(None - inferred from visual text overlay)", 2026-12-04). Each case below is a
  // `spoken_hook` measured in the live pick pool that day (49 of 305 rows were notes or templates).
  it.each([
    "(None - inferred from visual text overlay)",
    "(none — infer from caption/on-screen)",
    "(None - Visual Hook Only)",
    "(Inferred): Google Omni with no restrictions on Higgsfield!",
    "[No spoken dialogue]",
    "[Music Only]",
    "[No speech; text written on screen: 54 colors]",
    "[Topic] Isn't Just About [Common Belief]—It's About [Hidden Reality] Too.",
  ])("not a note or a template where the spoken line should be: %s", (spoken_hook) => {
    expect(isPickable(row({ spoken_hook }))).toBe(false);
  });

  it("a real line that opens on a stage direction in round brackets is still a line", () => {
    expect(isPickable(row({ spoken_hook: "(coughs) Was that a cough?" }))).toBe(true);
  });
});

describe("dailyOutlierPicks", () => {
  const pool = Array.from({ length: 30 }, () => row());

  it("six cards, each the source's own spoken hook, its still, link, views and receipt", () => {
    const picks = dailyOutlierPicks(pool, 20_000);
    expect(picks).toHaveLength(PICK_COUNT);
    const first = picks[0]!;
    const source = pool.find((r) => r.id === first.contentId)!;
    expect(first).toEqual({
      contentId: source.id,
      hook: source.spoken_hook!.trim(),
      coverUrl: DURABLE,
      videoUrl: source.video_url,
      views: "1.3M",
      multiplier: 7.5,
      handle: "creator",
    });
    expect(new Set(picks.map((p) => p.contentId)).size).toBe(PICK_COUNT);
  });

  it("the day decides the set: the same day gives the same six, the next day another six", () => {
    const today = dailyOutlierPicks(pool, 20_000).map((p) => p.contentId);
    expect(dailyOutlierPicks([...pool].reverse(), 20_000).map((p) => p.contentId)).toEqual(today);
    const tomorrow = dailyOutlierPicks(pool, 20_001).map((p) => p.contentId);
    expect(tomorrow.some((id) => !today.includes(id))).toBe(true);
  });

  it("only pickable rows ever show", () => {
    const mixed = [...pool, ...Array.from({ length: 30 }, () => row({ platform: "instagram" }))];
    for (let day = 0; day < 20; day++) {
      for (const pick of dailyOutlierPicks(mixed, day)) {
        expect(pool.some((r) => r.id === pick.contentId)).toBe(true);
      }
    }
  });

  it("a card never says a note, whatever the day", () => {
    const notes = Array.from({ length: 30 }, () => row({ spoken_hook: "(None - inferred from caption)" }));
    const mixed = [...pool, ...notes];
    for (let day = 0; day < 20; day++) {
      for (const pick of dailyOutlierPicks(mixed, day)) expect(pick.hook).not.toMatch(/^\(none/i);
    }
  });

  it("the line is drawn with its spaces collapsed", () => {
    const [pick] = dailyOutlierPicks([row({ spoken_hook: "  Wait   for\n it " })], 1);
    expect(pick?.hook).toBe("Wait for it");
  });

  it("nothing pickable: no cards", () => {
    expect(dailyOutlierPicks([row({ spoken_hook: null })], 1)).toEqual([]);
  });
});

// Owner 2026-12-04: the carousel's card says "N× usual", which is true only of a multiple measured
// against the creator's usual views. Any other basis is still picked, with its views and no receipt:
// a niche one (the batch it was scraped with, never printed anywhere) and a follower one (true, but
// "their followers" has no room beside Remix on a phone's card).
describe("the receipt on a pick: only an average baseline", () => {
  it.each([
    ["vs their usual views", true],
    ["vs median views", true],
    ["vs followers", false],
    ["vs niche", false],
    [null, false],
  ] as const)("%j: multiplier %s", (baseline_label, shown) => {
    const [pick] = dailyOutlierPicks([row({ baseline_label, outlier_multiplier: 73.77, views: 3_600_000 })], 1);
    expect(pick).toBeDefined();
    expect(pick!.views).toBe("3.6M");
    if (shown) expect(pick!.multiplier).toBe(73.77);
    else expect(pick).not.toHaveProperty("multiplier");
  });
});
