/**
 * Every path a stored `spoken_hook` takes to the model, and the writer that stores it, refuses a note.
 *
 * Measured 2026-12-04: 49 of 305 TikTok rows held "(None - inferred from caption)", "[Music Only]" and
 * the like in place of a spoken line, and the prompts quoted them as what the video said — adapt.ts
 * under "ran as (the real line)". Rows written before the extractor gate are still in the table, so
 * each reader is gated too. Real functions throughout; only the network (the LLM, Supabase) is faked.
 */

import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { adaptCorpusBlock, type AdaptCorpusInput } from "../adapt";
import { upsertOutlierTeardown, upsertPersonalTeardown, type SharedMatchRow } from "../corpus";
import { buildReferenceBlock, executeCorpusSearch } from "../corpus-tool";
import { buildCorpusBlock, type GroundingSkill } from "../prompt";
import { hasHookStructure } from "../rank";
import { hasReusableSignal, matchRowToExample } from "../retrieve";
import type { RetrievedExample } from "../types";
import type { RowLookup } from "./fake-teardown-table";
import { MEASURED_NOTES } from "./measured-notes";

const REAL = "Stop buying protein bars.";

function example(over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: "td-1",
    handle: "maker",
    videoUrl: "https://tiktok.com/@maker/video/1",
    coverUrl: null,
    platform: "tiktok",
    multiplier: 12,
    views: 1_000_000,
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "contrarian",
    format: "listicle",
    visualSetting: "studio_set",
    editingStyle: "office-room-yap",
    hookTechniques: [],
    niche: "health-fitness",
    similarity: 0.71,
    spokenHook: REAL,
    hookTemplate: "Stop buying [product category].",
    template: { name: "Myth-swap", slots: [], skeleton: ["myth", "swap"], guidance: "lead with the myth" },
    idea: null,
    whyItWorks: "pattern interrupt",
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    ...over,
  };
}

function row(over: Partial<SharedMatchRow> = {}): SharedMatchRow {
  return {
    id: "td-1",
    similarity: 0.8,
    platform: "tiktok",
    platform_video_id: "v1",
    video_url: "https://tiktok.com/@maker/video/1",
    cover_url: null,
    creator_handle: "maker",
    source_pool: "curated",
    trust_weight: 1,
    views: 2_000_000,
    follower_count: 14_000,
    outlier_multiplier: 12,
    baseline_label: "vs followers",
    engagement_rate: 0.06,
    posted_at: "2026-07-01T00:00:00Z",
    proof_captured_at: "2026-07-10T00:00:00Z",
    niche: "food",
    hook_archetype: "contrarian",
    format: "listicle",
    visual_hook: "studio_set",
    editing_style: "office-room-yap",
    hook_techniques: null,
    spoken_hook: REAL,
    hook_template: "Stop buying [product category].",
    hook_source: "caption_fallback",
    idea: null,
    template: null,
    why_it_works: "pattern interrupt",
    ...over,
  };
}

/** The part of a note that no real prompt line would carry: its words, minus the brackets. */
const tell = (note: string) => note.replace(/^[[(]/, "").slice(0, 12);

// ─── The writer ─────────────────────────────────────────────────────────────

function fakeSupabase() {
  const rows: Array<Record<string, unknown>> = [];
  const upsert = vi.fn((r: Record<string, unknown>) => {
    rows.push(r);
    return { select: () => ({ single: async () => ({ data: { id: "row-1" }, error: null }) }) };
  });
  // The shared writer looks the video up first (a curated row is never replaced by a live write);
  // nothing is stored here, so the look-up finds no row.
  const noRow: RowLookup = { eq: () => noRow, maybeSingle: async () => ({ data: null, error: null }) };
  return { supabase: { from: () => ({ upsert, select: () => noRow }) } as unknown as SupabaseClient, rows };
}

const SHARED = { platform: "tiktok", platformVideoId: "v1", sourcePool: "scraped" as const, coverUrl: null };

describe("the corpus writer stores a note as null", () => {
  it.each(MEASURED_NOTES)("shared row: %j → spoken_hook null", async (note) => {
    const { supabase, rows } = fakeSupabase();
    await upsertOutlierTeardown(supabase, { ...SHARED, spokenHook: note, hookTemplate: "[X] works" });
    expect(rows[0]).toMatchObject({ spoken_hook: null, hook_template: "[X] works" });
  });

  it.each(MEASURED_NOTES)("personal row: %j → spoken_hook null", async (note) => {
    const { supabase, rows } = fakeSupabase();
    await upsertPersonalTeardown(supabase, { ...SHARED, userId: "u1", spokenHook: note });
    expect(rows[0]).toMatchObject({ spoken_hook: null });
  });

  it("a real line is stored", async () => {
    const { supabase, rows } = fakeSupabase();
    await upsertOutlierTeardown(supabase, { ...SHARED, spokenHook: REAL });
    expect(rows[0]).toMatchObject({ spoken_hook: REAL });
  });
});

// ─── The retrieval boundary ─────────────────────────────────────────────────

describe("a stored note stops at the retrieval boundary", () => {
  it.each(MEASURED_NOTES)("matchRowToExample: %j → spokenHook null", (note) => {
    expect(matchRowToExample(row({ spoken_hook: note })).spokenHook).toBeNull();
  });

  it("a real line passes", () => {
    expect(matchRowToExample(row()).spokenHook).toBe(REAL);
  });

  it.each(MEASURED_NOTES)("a row whose only hook signal is a note (%j) carries none", (note) => {
    const bare = row({ spoken_hook: note, hook_template: null });
    expect(hasReusableSignal(bare)).toBe(false);
    expect(hasHookStructure(bare)).toBe(false);
  });
});

// ─── The prompts ────────────────────────────────────────────────────────────

describe("buildCorpusBlock never quotes a note as the line", () => {
  const skills: GroundingSkill[] = ["hooks", "ideas", "script"];

  it.each(skills.flatMap((s) => MEASURED_NOTES.map((n) => [s, n] as const)))(
    "%s, with a madlib: %j is not shown",
    (skill, note) => {
      const corpus = buildCorpusBlock([example({ spokenHook: note })], skill).corpus!;
      expect(corpus).not.toContain(tell(note));
      expect(corpus).not.toMatch(/ran as:|opened with:/);
    },
  );

  it.each(MEASURED_NOTES)("hooks, no madlib: %j is not dressed as a proven line", (note) => {
    const corpus = buildCorpusBlock([example({ spokenHook: note, hookTemplate: null })], "hooks").corpus!;
    expect(corpus).not.toContain("proven line");
    expect(corpus).not.toContain(tell(note));
  });

  it.each(MEASURED_NOTES)("ideas, no idea facet: %j is not the topic", (note) => {
    const corpus = buildCorpusBlock([example({ spokenHook: note, idea: null })], "ideas").corpus!;
    expect(corpus).not.toContain(tell(note));
    expect(corpus).toContain("(untitled)");
  });

  it("a real line is still quoted in each skill", () => {
    expect(buildCorpusBlock([example()], "hooks").corpus).toContain(`ran as: "${REAL}"`);
    expect(buildCorpusBlock([example()], "script").corpus).toContain(`opened with: "${REAL}"`);
    expect(buildCorpusBlock([example({ idea: null })], "ideas").corpus).toContain(REAL);
  });
});

describe("adapt's decode view never calls a note 'the real line'", () => {
  const input = (ex: RetrievedExample): AdaptCorpusInput => ({
    skill: "hooks",
    ask: "hooks for protein",
    niche: "health-fitness",
    platform: "tiktok",
    profile: { niche_primary: "health-fitness" },
    examples: [ex],
  });

  async function promptFor(ex: RetrievedExample): Promise<string> {
    let seen = "";
    await adaptCorpusBlock(input(ex), {
      complete: async (system, user) => {
        seen = `${system}\n${user}`;
        return JSON.stringify({ structures: [] });
      },
    });
    return seen;
  }

  it.each(MEASURED_NOTES)("%j is not in the prompt", async (note) => {
    const prompt = await promptFor(example({ spokenHook: note }));
    expect(prompt).not.toContain("the real line");
    expect(prompt).not.toContain(tell(note));
  });

  it("a real line is", async () => {
    expect(await promptFor(example())).toContain(`ran as (the real line): "${REAL}"`);
  });
});

describe("the chat's corpus tool never hands the model a note as spoken_hook", () => {
  const retrieveWith = (ex: RetrievedExample) =>
    vi.fn(async () => ({ examples: [ex], enough: false, stats: {} })) as never;

  it.each(MEASURED_NOTES)("tool result: %j → spoken_hook empty", async (note) => {
    const res = await executeCorpusSearch({ query: "protein" }, "tiktok", 1, retrieveWith(example({ spokenHook: note })));
    const parsed = JSON.parse(res.content) as { results: Array<{ spoken_hook: string }> };
    expect(parsed.results[0]!.spoken_hook).toBe("");
    expect(res.content).not.toContain(tell(note));
  });

  it("tool result: a real line is handed over", async () => {
    const res = await executeCorpusSearch({ query: "protein" }, "tiktok", 1, retrieveWith(example()));
    expect((JSON.parse(res.content) as { results: Array<{ spoken_hook: string }> }).results[0]!.spoken_hook).toBe(REAL);
  });

  it.each(MEASURED_NOTES)("reference block: %j is no Hook", (note) => {
    const block = buildReferenceBlock([example({ spokenHook: note })]);
    expect(block).not.toContain("Hook:");
    expect(block).not.toContain(tell(note));
  });

  it("reference block: a real line is the Hook", () => {
    expect(buildReferenceBlock([example()])).toContain(`Hook: "${REAL}".`);
  });
});
