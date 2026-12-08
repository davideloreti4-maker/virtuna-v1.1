/**
 * The carousel's daily six from the collection (owner 2026-11-26): which rows qualify, what a card
 * says, and that the day — not the viewer — decides the set. Real selection code, plain rows.
 */

import { describe, expect, it } from "vitest";

import { badgeOf, lineOf } from "@/lib/discover-next/card";
import type { SharedMatchRow } from "@/lib/grounding/corpus";
import { PICK_COUNT, dailyOutlierPicks, isCleanLine, isLatinLine, isPickable } from "../outlier-picks";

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
    // A curated row's basis: measured against the creator's average.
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

  it("an Instagram reel with the same bar (spec 2026-12-07 §3 PR2: Remix reads Instagram)", () => {
    expect(isPickable(row({ platform: "instagram", video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/" }))).toBe(true);
  });

  it("a spoken line that merely mentions 'none' or holds brackets later is still a hook", () => {
    expect(isPickable(row({ spoken_hook: "None of my friends believed this (until now)" }))).toBe(true);
  });

  it.each<[string, Partial<SharedMatchRow>]>([
    ["an Instagram row whose reel link has no valid shortcode", { platform: "instagram", video_url: "https://www.instagram.com/reel/x" }],
    ["a YouTube row", { platform: "youtube", video_url: "https://www.youtube.com/shorts/dQw4w9WgXcQ" }],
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

  it("six cards, each the video as Discover's card draws it (its line, still, handle, views and score) and its link", () => {
    const picks = dailyOutlierPicks(pool, 20_000);
    expect(picks).toHaveLength(PICK_COUNT);
    const first = picks[0]!;
    const source = pool.find((r) => r.id === first.contentId)!;
    expect(first).toEqual({
      contentId: source.id,
      videoUrl: source.video_url,
      card: {
        id: source.id,
        coverUrl: DURABLE,
        handle: " creator ",
        spokenHook: source.spoken_hook,
        niche: null,
        platform: "tiktok",
        views: 1_250_000,
        postedAt: null,
        multiplier: 7.5,
        baselineLabel: "vs their usual views",
        proven: true,
        extreme: false,
        formats: [],
      },
    });
    expect(lineOf(first.card)).toBe(source.spoken_hook!.trim());
    expect(badgeOf(first.card)).toBe("7.5×");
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
      for (const pick of dailyOutlierPicks(mixed, day)) expect(lineOf(pick.card)).not.toMatch(/^\(none/i);
    }
  });

  it("the line is drawn with its spaces collapsed", () => {
    const [pick] = dailyOutlierPicks([row({ spoken_hook: "  Wait   for\n it " })], 1);
    expect(lineOf(pick!.card)).toBe("Wait for it");
  });

  it("nothing pickable: no cards", () => {
    expect(dailyOutlierPicks([row({ spoken_hook: null })], 1)).toEqual([]);
  });
});

// Owner 2026-12-05 ("it doesn't show the outlier score"): a pick's score is Discover's badge, shown for a
// multiple against the creator's average or their followers, never the niche's (ruled views only,
// 2026-12-04), and only a video with that badge is picked, so every card shows its proof. The 12-04
// rule printed only an average ("N× usual"): 4 of the day's 6, all follower-measured, showed none.
describe("the score on a pick: Discover's badge, and only videos that have one", () => {
  it.each([
    ["vs their usual views", "74×"],
    ["vs median views", "74×"],
    ["vs followers", "74×"],
  ] as const)("%j is picked with its score, %s", (baseline_label, badge) => {
    const [pick] = dailyOutlierPicks([row({ baseline_label, outlier_multiplier: 73.77, views: 3_600_000 })], 1);
    expect(pick).toBeDefined();
    expect(badgeOf(pick!.card)).toBe(badge);
    expect(pick!.card.views).toBe(3_600_000);
  });

  it.each([["vs niche"], [null]] as const)("%j has no score it may print: not picked", (baseline_label) => {
    expect(isPickable(row({ baseline_label, outlier_multiplier: 73.77 }))).toBe(false);
    expect(dailyOutlierPicks([row({ baseline_label, outlier_multiplier: 73.77 })], 1)).toEqual([]);
  });

  it("past 100, Discover's 100×+ (a small account makes the number shaky)", () => {
    const [pick] = dailyOutlierPicks([row({ baseline_label: "vs followers", outlier_multiplier: 2436.17 })], 1);
    expect(badgeOf(pick!.card)).toBe("100×+");
    expect(pick!.card.extreme).toBe(true);
  });
});

// Home is English: a line in another script led the day's row on 2026-12-05 (an Urdu line).
describe("the line's script", () => {
  it.each([
    ["Wait for it", true],
    ["So Lidl 7 Abendessen 3 Mittagessen für 80 Euro", true],
    ["Café crème, s'il vous plaît", true],
    ["I met محمد at the gym and he said this", true],
    ["نمبر ایک مٹر چھیلنے میں بہت زیادہ سمے لگتا ہو", false],
    ["Это работает каждый раз", false],
    ["これは本当に効く", false],
    ["🔥🔥🔥", false],
  ] as const)("%j: Latin %s", (line, latin) => {
    expect(isLatinLine(line)).toBe(latin);
  });

  it("a line in another script is not picked", () => {
    expect(isPickable(row({ spoken_hook: "نمبر ایک مٹر چھیلنے میں بہت زیادہ سمے لگتا ہو" }))).toBe(false);
  });
});

// Owner 2026-12-05: Home is the first screen, and its row opened on an explicit lyric. Whole words only.
describe("explicit lines stay off Home", () => {
  it.each([
    "Baddest bitch in my city and I'm still in the coupe.",
    "This thing is called rat the fuck.",
    "The amount of fucking time that I wasted",
    "Stop the bullshit and do this",
    "What a f*cking week",
    "SHIT, that worked",
  ])("%j is not said", (line) => {
    expect(isCleanLine(line)).toBe(false);
  });

  it.each([
    "Three levels of popcorn, class is in session",
    "My first assessment as a bassist",
    "Reading Dickens with a cocktail in Scunthorpe",
    "The peacock titles that worked",
    "Shiitake mushrooms, three ways",
    "Why aren't more people doing this?",
  ])("%j is said (no whole explicit word)", (line) => {
    expect(isCleanLine(line)).toBe(true);
  });

  it("an explicit line is not picked, however strong its score", () => {
    const explicit = row({ spoken_hook: "Baddest bitch in my city", outlier_multiplier: 600 });
    expect(isPickable(explicit)).toBe(false);
    for (let day = 0; day < 20; day++) {
      expect(dailyOutlierPicks([explicit, ...Array.from({ length: 12 }, () => row())], day).some((p) => p.contentId === explicit.id)).toBe(false);
    }
  });
});
