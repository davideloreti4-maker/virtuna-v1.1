/**
 * §P BUILD step 3 — enrich-signature.ts unit tests (mock-first, zero network/LLM).
 *
 * All I/O is injected via `deps`, so these tests never touch DashScope or Apify.
 * Covers: top-video selection, VTT→text, the orchestrator wiring (deps called with the
 * right shapes), engine-fill of temperature/disposition from the canonical map (LLM
 * never decides those), graceful watch degradation, and provenance derivation.
 */

import { describe, it, expect, vi } from "vitest";
import {
  enrichSignature,
  engagementScore,
  watchContext,
  selectTopVideos,
  vttToText,
  prepareWatchUrl,
  watchSystemFor,
  synthSystemFor,
  type WatchNote,
  type EnrichInput,
  type EnrichDeps,
  type SynthPayload,
} from "../enrich-signature";
import { TEMPERATURE_DISPOSITION } from "../temperature-disposition";
import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";
import type { ProfileData, VideoData } from "@/lib/scraping/types";

// ─── Fixtures ────────────────────────────────────────────────────────────────────

function makeProfile(): ProfileData {
  return {
    handle: "testcreator",
    displayName: "Test Creator",
    bio: "ADHD productivity & fast systems",
    avatarUrl: "https://example.com/a.jpg",
    verified: true,
    followerCount: 142_000,
    followingCount: 300,
    heartCount: 3_200_000,
    videoCount: 87,
  };
}

function makeVideo(i: number, views: number, saves: number, shares: number): VideoData {
  return {
    platformVideoId: `vid_${i}`,
    videoUrl: `https://www.tiktok.com/@testcreator/video/${i}`,
    caption: `Caption ${i} #adhd #productivity`,
    views,
    likes: Math.round(views * 0.05),
    comments: Math.round(views * 0.01),
    shares,
    saves,
    hashtags: ["adhd", "productivity"],
    durationSeconds: 30,
    postedAt: new Date("2026-06-01"),
    subtitleUrl: `https://www.tiktok.com/subs/${i}.vtt`,
    mediaUrl: `https://api.apify.com/v2/key-value-stores/abc/records/video-${i}`,
  };
}

/** An Instagram reel as the remap writes it: shares and saves null. */
function makeReel(i: number, views: number, likes: number, comments: number): VideoData {
  return {
    platformVideoId: `DgReel${i}`,
    videoUrl: `https://www.instagram.com/reel/DgReel${i}/`,
    caption: `Reel ${i}`,
    views,
    likes,
    comments,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 20,
    postedAt: new Date("2026-12-01T10:00:00Z"),
    mediaUrl: `https://scontent-fco2-1.cdninstagram.com/v/t16/DgReel${i}.mp4?oe=6B18B1F4`,
  };
}

/** 10 reactors that satisfy the synth contract (shares + weights Σ=1, all slugs once). */
function makeSynth() {
  const personas = ARCHETYPES.map((archetype, idx) => ({
    archetype,
    share: idx === 0 ? 0.1 : 0.1, // even 0.1 × 10 = 1.0
    reaction_frame: `frame for ${archetype}`,
    evidence: `evidence ${idx}`,
  }));
  return {
    creator_persona: {
      content_description: "ADHD productivity systems",
      context: "Audience: founders. Voice: blunt. AVOID: hype.",
      writing_style_sample: "If you want more views, it's called hook alignment...",
      format_signature: "fast-cut talking head with on-screen text",
    },
    audience: {
      follower_tier: "mid",
      maturity: "established" as const,
      temperature_mix: { cold: 0.2, warm: 0.5, hot: 0.3 },
      interest_tags: ["adhd", "productivity", "tools"],
      topic_vocab: ["adhd_hacks", "system_building", "spectacle", "relatable"],
      what_resonates: "step-by-step saves",
      what_falls_flat: "talking-head storytime",
      persona_weights: { fyp: 0.55, niche: 0.3, loyalist: 0.1, cross_niche: 0.05 },
      personas,
    },
    summary: "warm, save-heavy productivity crowd",
  };
}

function makeInput(videos: VideoData[]): EnrichInput {
  return {
    handle: "testcreator",
    profile: makeProfile(),
    videos,
    subCoverage: `${videos.length}/${videos.length}`,
    goalIntent: "grow",
  };
}

const WATCH_NOTE: WatchNote = {
  content: "productivity tip",
  format: "talking head",
  visual_style: "fast cuts",
  audio: "blunt voiceover",
  hook_type: "promise",
  why_it_works: "clear utility",
  creator_voice_1liner: "blunt data-backed founder",
};

// ─── selectTopVideos ───────────────────────────────────────────────────────────────

describe("selectTopVideos", () => {
  it("ranks by (saves+shares)/views and returns at most 5", () => {
    const videos = Array.from({ length: 8 }, (_, i) =>
      makeVideo(i, 10_000, i * 100, i * 10),
    );
    const top = selectTopVideos(videos);
    expect(top.length).toBeLessThanOrEqual(5);
    // Highest engagement (i=7) must be first.
    expect(top[0]!.platformVideoId).toBe("vid_7");
  });

  it("returns all videos when fewer than the min are available", () => {
    const videos = [makeVideo(0, 1000, 50, 5), makeVideo(1, 1000, 10, 1)];
    const top = selectTopVideos(videos);
    expect(top).toHaveLength(2);
  });
});

// ─── vttToText ─────────────────────────────────────────────────────────────────────

describe("vttToText", () => {
  it("strips WEBVTT header, indices, timestamps, and inline tags", () => {
    const vtt = [
      "WEBVTT",
      "",
      "1",
      "00:00:00.000 --> 00:00:02.000",
      "<c>If you want</c> more views",
      "",
      "2",
      "00:00:02.000 --> 00:00:04.000",
      "it's called hook alignment",
    ].join("\n");
    const text = vttToText(vtt);
    expect(text).toBe("If you want more views it's called hook alignment");
    expect(text).not.toContain("-->");
    expect(text).not.toContain("WEBVTT");
  });

  it("de-dups consecutive identical rolling-caption lines", () => {
    const vtt = ["WEBVTT", "", "00:00:00.000 --> 00:00:01.000", "hello", "00:00:01.000 --> 00:00:02.000", "hello"].join("\n");
    expect(vttToText(vtt)).toBe("hello");
  });
});

// ─── prepareWatchUrl (SSRF guard — and NO credential on the URL) ──────────────────

describe("prepareWatchUrl", () => {
  it("never puts the Apify token on the URL (the URL's reader is a third party)", () => {
    // Until 2026-12-06 this asserted the opposite — `token=tok123` appended "because DashScope
    // needs it" — which pinned the leak in place. The watch re-hosts the record instead; see
    // enrich-signature.watch-media.test.ts.
    const prev = process.env.APIFY_TOKEN;
    process.env.APIFY_TOKEN = "tok123";
    const url = "https://api.apify.com/v2/key-value-stores/x/records/v1?signature=abc";
    const out = prepareWatchUrl(url);
    expect(out).toBe(url);
    expect(out).not.toContain("tok123");
    process.env.APIFY_TOKEN = prev;
  });

  it("rejects non-allowlisted hosts and non-https (SSRF guard) → null", () => {
    expect(prepareWatchUrl("https://evil.example.com/v.mp4")).toBeNull();
    expect(prepareWatchUrl("http://api.apify.com/v.mp4")).toBeNull();
    expect(prepareWatchUrl("not a url")).toBeNull();
  });

  it("passes a TikTok CDN url through unchanged", () => {
    const out = prepareWatchUrl("https://v16.tiktokcdn.com/abc.mp4");
    expect(out).toBe("https://v16.tiktokcdn.com/abc.mp4");
  });
});

// ─── enrichSignature orchestration ───────────────────────────────────────────────

describe("enrichSignature", () => {
  function makeDeps(overrides: Partial<EnrichDeps> = {}): EnrichDeps {
    return {
      watchVideo: vi.fn(async () => WATCH_NOTE),
      fetchSubtitle: vi.fn(async () => "If you want more views it's called hook alignment"),
      synthesize: vi.fn(async () => makeSynth()),
      ...overrides,
    };
  }

  it("builds a signature with exactly 10 reactors", async () => {
    const videos = Array.from({ length: 12 }, (_, i) => makeVideo(i, 10_000, i * 80, i * 8));
    const sig = await enrichSignature(makeInput(videos), makeDeps());
    expect(sig.audience.personas).toHaveLength(10);
  });

  it("engine-fills temperature/disposition from the canonical map, NOT the LLM", async () => {
    const videos = Array.from({ length: 12 }, (_, i) => makeVideo(i, 10_000, i * 80, i * 8));
    const sig = await enrichSignature(makeInput(videos), makeDeps());
    for (const p of sig.audience.personas) {
      const canon = TEMPERATURE_DISPOSITION[p.archetype];
      expect(p.temperature).toBe(canon.temperature);
      expect(p.disposition).toBe(canon.disposition);
    }
  });

  it("passes derived persona_weights through untouched (reality-first, P-5)", async () => {
    const sig = await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), makeDeps());
    expect(sig.audience.persona_weights).toEqual({ fyp: 0.55, niche: 0.3, loyalist: 0.1, cross_niche: 0.05 });
  });

  it("watches at most 5 videos and records videos_watched in provenance", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    const videos = Array.from({ length: 12 }, (_, i) => makeVideo(i, 10_000, i * 80, i * 8));
    const sig = await enrichSignature(makeInput(videos), makeDeps({ watchVideo: watch }));
    expect(watch).toHaveBeenCalledTimes(5);
    expect(sig.provenance.videos_watched).toBe(5);
    expect(sig.provenance.videos_analyzed).toBe(12);
  });

  // ── The watcher is SIGHTED BUT DEAF (role audience.watch, 2026-08-05) ───────────
  //
  // These pin the ORDERING, which is the part that is easy to break and impossible to see: the
  // subtitle fetch has to complete BEFORE the watch, or the watch gets no speech at all and the
  // `audio` field silently becomes guesswork from the picture. Nothing else in the build would
  // notice — the signature would still be produced, just deafer.
  it("hands each watch the post's own transcript", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    const videos = Array.from({ length: 3 }, (_, i) => makeVideo(i, 10_000, i * 80, i * 8));
    await enrichSignature(
      makeInput(videos),
      makeDeps({
        watchVideo: watch,
        // Echo the URL back so we can prove each video got ITS OWN subtitles, not a neighbour's.
        fetchSubtitle: vi.fn(async (url: string) => `transcript for ${url}`),
      }),
    );

    expect(watch).toHaveBeenCalledTimes(3);
    for (const call of watch.mock.calls) {
      const [mp4, , transcript] = call as unknown as [string, string, string | null];
      // makeVideo builds subtitleUrl from the same index as the mp4 — so a mismatch here means
      // transcripts were paired to the wrong posts.
      const i = mp4.match(/video-(\d+)/)?.[1];
      expect(i).toBeDefined();
      expect(transcript).toBe(`transcript for https://www.tiktok.com/subs/${i}.vtt`);
    }
  });

  it("watches a post with no published subtitles rather than skipping it", async () => {
    // Coverage is partial by nature (a live @zachking run recorded 8/12). A post with no subs is
    // a silent-visual creator's normal case — the Khaby class — and must still be watched.
    const watch = vi.fn(async () => WATCH_NOTE);
    const videos: VideoData[] = Array.from({ length: 3 }, (_, i) => {
      const v = makeVideo(i, 10_000, i * 80, i * 8);
      return i === 0 ? { ...v, subtitleUrl: undefined } : v;
    });
    await enrichSignature(makeInput(videos), makeDeps({ watchVideo: watch }));

    expect(watch).toHaveBeenCalledTimes(3);
    const transcripts = watch.mock.calls.map((c) => (c as unknown as unknown[])[2]);
    expect(transcripts).toContain(null); // the sub-less post: watched, with nothing to hear
    expect(transcripts.filter(Boolean)).toHaveLength(2);
  });

  it("still watches when the subtitle fetch itself fails", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    const videos = [makeVideo(0, 10_000, 400, 100)];
    const sig = await enrichSignature(
      makeInput(videos),
      makeDeps({ watchVideo: watch, fetchSubtitle: vi.fn(async () => null) }),
    );
    expect(watch).toHaveBeenCalledTimes(1);
    expect((watch.mock.calls[0] as unknown as unknown[])[2]).toBeNull();
    expect(sig.provenance.videos_watched).toBe(1);
  });

  it("degrades gracefully when a watch returns null (counts only survivors)", async () => {
    let n = 0;
    const watch = vi.fn(async () => (n++ === 0 ? null : WATCH_NOTE)); // first fails
    const videos = Array.from({ length: 5 }, (_, i) => makeVideo(i, 10_000, i * 80, i * 8));
    const sig = await enrichSignature(makeInput(videos), makeDeps({ watchVideo: watch }));
    expect(sig.provenance.videos_watched).toBe(4);
  });

  it("feeds the synth payload real engagement ratios + transcripts", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    const videos = [makeVideo(0, 10_000, 400, 100)]; // saveRate 4%, shareRate 1%
    await enrichSignature(makeInput(videos), makeDeps({ synthesize: synth }));
    const payload = synth.mock.calls[0]![0];
    expect(payload.videos[0]!.saveRate).toBeCloseTo(4.0, 1);
    expect(payload.videos[0]!.shareRate).toBeCloseTo(1.0, 1);
    expect(payload.videos[0]!.subtitleText).toContain("hook alignment");
    expect(payload.watchNotes).toHaveLength(1);
    expect(payload.goalIntent).toBe("grow");
  });

  it("skips videos with no mediaUrl (no rehost path) and counts only watched", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    const videos = Array.from({ length: 4 }, (_, i) => {
      const v = makeVideo(i, 10_000, i * 80, i * 8);
      if (i < 2) delete v.mediaUrl; // 2 of 4 have no downloadable mp4
      return v;
    });
    const sig = await enrichSignature(makeInput(videos), makeDeps({ watchVideo: watch }));
    expect(watch).toHaveBeenCalledTimes(2);
    expect(sig.provenance.videos_watched).toBe(2);
  });

  it("records sub_coverage + handle in provenance", async () => {
    const sig = await enrichSignature(makeInput([makeVideo(0, 1000, 50, 5)]), makeDeps());
    expect(sig.provenance.handle).toBe("testcreator");
    expect(sig.provenance.sub_coverage).toBe("1/1");
  });
});

// ─── Progress staging (2026-07-14) ──────────────────────────────────────────────
//
// The SSE route awaits ONE opaque promise covering watch + synthesis, so it cannot see these
// boundaries from outside. Live (@zachking) the UI therefore sat on "Reading your followers…"
// for 126s while THIS code was watching videos, then flashed "Building your audience profile…"
// for 1s while a DB row was written. These tests pin the announcement to the WORK — a stage must
// fire BEFORE the phase it names, not after it.

describe("enrichSignature — onStage announces each phase as it BEGINS", () => {
  const videos = [makeVideo(0, 10_000, 400, 100), makeVideo(1, 8_000, 200, 50)];

  it("emits watching → synthesizing, each BEFORE its own work runs", async () => {
    const timeline: string[] = [];

    await enrichSignature(makeInput(videos), {
      watchVideo: vi.fn(async () => {
        timeline.push("work:watch");
        return WATCH_NOTE;
      }),
      fetchSubtitle: vi.fn(async () => null),
      synthesize: vi.fn(async () => {
        timeline.push("work:synthesize");
        return makeSynth();
      }),
      onStage: (stage) => timeline.push(`stage:${stage}`),
    });

    // The announcement precedes the work it names — that is the whole contract.
    expect(timeline.indexOf("stage:watching")).toBeGreaterThanOrEqual(0);
    expect(timeline.indexOf("stage:watching")).toBeLessThan(timeline.indexOf("work:watch"));
    expect(timeline.indexOf("stage:synthesizing")).toBeLessThan(
      timeline.indexOf("work:synthesize"),
    );
    // ...and synthesis is announced only AFTER the watching is done — not up front.
    expect(timeline.lastIndexOf("work:watch")).toBeLessThan(
      timeline.indexOf("stage:synthesizing"),
    );
  });

  it("is entirely optional — no onStage, no throw (every existing caller still works)", async () => {
    await expect(
      enrichSignature(makeInput(videos), {
        watchVideo: vi.fn(async () => WATCH_NOTE),
        fetchSubtitle: vi.fn(async () => null),
        synthesize: vi.fn(async () => makeSynth()),
      }),
    ).resolves.toBeTruthy();
  });

  // ─── v2: custom-per-creator persona fields flow through (Audience Sim v2, Stage 1) ─────
  it("carries the v2 custom persona fields (display_name, blurb, axes) + topic_vocab into the signature", async () => {
    const base = makeSynth();
    const custom = {
      ...base,
      audience: {
        ...base.audience,
        topic_vocab: ["sleight_of_hand", "spectacle", "humor"],
        personas: base.audience.personas.map((p, i) => ({
          ...p,
          display_name: `Custom ${i}`,
          blurb: `blurb ${i}`,
          reaction: {
            interests: { spectacle: 0.8 },
            hookSensitivity: 0.5,
            noveltyBias: 0.4,
            skepticism: 0.3,
            attentionSpan: 0.6,
          },
          behavior: {
            watchThrough: 0.5,
            sharePropensity: 0.4,
            commentPropensity: 0.3,
            savePropensity: 0.7,
          },
        })),
      },
    };
    const sig = await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), {
      watchVideo: vi.fn(async () => WATCH_NOTE),
      fetchSubtitle: vi.fn(async () => null),
      synthesize: vi.fn(async () => custom),
    });
    expect(sig.audience.topic_vocab).toEqual(["sleight_of_hand", "spectacle", "humor"]);
    expect(sig.audience.personas[0]!.display_name).toBe("Custom 0");
    expect(sig.audience.personas[0]!.blurb).toBe("blurb 0");
    expect(sig.audience.personas[0]!.reaction?.hookSensitivity).toBe(0.5);
    expect(sig.audience.personas[0]!.reaction?.interests.spectacle).toBe(0.8);
    expect(sig.audience.personas[0]!.behavior?.savePropensity).toBe(0.7);
  });

  it("is legacy-safe — a synth without v2 persona fields yields personas that omit them (display falls back to archetype)", async () => {
    const sig = await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), {
      watchVideo: vi.fn(async () => WATCH_NOTE),
      fetchSubtitle: vi.fn(async () => null),
      synthesize: vi.fn(async () => makeSynth()),
    });
    expect(sig.audience.personas[0]!.display_name).toBeUndefined();
    expect(sig.audience.personas[0]!.reaction).toBeUndefined();
    expect(sig.audience.personas[0]!.behavior).toBeUndefined();
  });
});

describe("watchSystemFor — the watcher's system prompt names the platform", () => {
  it("TikTok's is byte for byte the prompt it was (cache prefix, D-17)", () => {
    expect(watchSystemFor("tiktok")).toBe(`You analyze ONE TikTok to model the CREATOR's style and WHY their audience rewards it.
WATCH the visuals. You CANNOT hear this video — any speech is supplied to you as a transcript.
Return ONLY JSON, concrete, no preamble:
{"content","format","visual_style","audio","hook_type","why_it_works","creator_voice_1liner"}
("audio" = how they speak, judged ONLY from the supplied transcript: "no speech" if the video
carries none, "unknown" if no transcript was supplied. NEVER guess music, sound effects or tone
of voice from the picture.)`);
  });

  it("Instagram's names a Reel and differs in that phrase only", () => {
    const instagram = watchSystemFor("instagram");
    expect(instagram).toBe(watchSystemFor("tiktok").replace("ONE TikTok", "ONE Instagram Reel"));
    expect(instagram).toContain("You analyze ONE Instagram Reel to model");
    expect(instagram).not.toContain("TikTok");
  });
});

describe("synthSystemFor — the synthesis is told which numbers the platform publishes", () => {
  it("TikTok's is byte for byte the prompt it was (cache prefix, D-17)", () => {
    expect(synthSystemFor("tiktok")).toBe(`You build a creator's AUDIENCE SIGNATURE from REAL scraped data. Reality first; goal_intent is only a tie-break lens, never the source. Map the audience onto the FIXED 10 archetypes (below) — fill ALL 10, shares sum to 1.0. Derive temperature_mix + dispositions + weights from the engagement RATIOS; never invent counts or demographics. creator_persona.voice comes from the transcript/caption + watchNotes.
Each persona keeps its fixed archetype slug, but MAKE IT SPECIFIC TO THIS CREATOR — not a generic template: give it a display_name (a concrete human label for how THIS creator's audience actually shows up, e.g. "Frame-by-frame editors" — a PLURAL group of real people; never the raw archetype word, and never a "The <Adjective> <Noun>" singular marketing-persona title like "The Tech Trend Hunter"), a one-line blurb in that viewer's voice, a reaction_frame (ONE plain sentence in everyday words on what makes these people stop, stay, or scroll — e.g. "Scrolls past unless the first two seconds land; distrusts big claims." The creator reads it verbatim on the audience board, so never analyst jargon like "Passive consumption driven by visual novelty"), and scored reaction+behavior axes (every value 0..1) that FOLLOW from the real engagement data. Also emit topic_vocab: 8-14 lowercase_snake tags mixing this niche's subjects WITH cross-cutting appeal registers (spectacle, humor, relatable, transformation, satisfying, educational). Each persona's reaction.interests references ONLY topic_vocab tags — only the ones that segment truly cares about. Spread the 10 across the axes (a lurker and a niche_deep_buyer are opposites, not neighbours), but keep them TRUE to this creator. Return ONLY JSON matching this schema, no preamble:
{
  "creator_persona": { "content_description": "<niche, 1 line>", "context": "<audience · voice · formats · expertise · AVOID>", "writing_style_sample": "<verbatim transcript/caption of the top video>", "format_signature": "<video format/style from watchNotes>" },
  "audience": {
    "follower_tier": "new|small|mid|large|mega|null",
    "maturity": "new|growing|established",
    "temperature_mix": { "cold": 0.0, "warm": 0.0, "hot": 0.0 },
    "interest_tags": ["..."],
    "topic_vocab": ["<niche subject or appeal register, lowercase_snake>"],
    "what_resonates": "<from winners + watchNotes>",
    "what_falls_flat": "<from low-engagement videos>",
    "persona_weights": { "fyp":0.0,"niche":0.0,"loyalist":0.0,"cross_niche":0.0 },
    "personas": [ { "archetype":"<slug>","share":0.0,"display_name":"<creator-specific label>","blurb":"<one line in this viewer's voice>","reaction_frame":"<what makes THIS segment stop, stay, or scroll — plain everyday words>","evidence":"<engagement-ratio proof>","reaction":{"interests":{"<topic_vocab tag>":0.0},"hookSensitivity":0.0,"noveltyBias":0.0,"skepticism":0.0,"attentionSpan":0.0},"behavior":{"watchThrough":0.0,"sharePropensity":0.0,"commentPropensity":0.0,"savePropensity":0.0} } ]
  },
  "summary": "<reveal-screen copy, 1-2 sentences>"
}
temperature_mix sums to 1.0. persona_weights sums to 1.0. EXACTLY 10 personas, shares sum to 1.0, one per slug. Every reaction/behavior axis in [0,1]; interests keys come only from topic_vocab.
FIXED ARCHETYPES (archetype | temperature | disposition | weight-slot):
 tough_crowd|cold|skeptic|fyp · lurker|cold|lurker|fyp · high_engager|warm|connector|fyp · saver|warm|collector|fyp · sharer|warm|connector|fyp · purposeful_viewer|warm|scanner|niche · niche_deep_buyer|hot|converter|niche · niche_deep_scout|hot|skeptic|niche · loyalist|hot|connector|loyalist · cross_niche_curiosity|cold|scanner|cross_niche`);
  });

  it("Instagram's is TikTok's plus one line: saves and shares are null, read likes and comments per view", () => {
    const instagram = synthSystemFor("instagram");
    expect(instagram).toBe(
      synthSystemFor("tiktok") +
        "\nOn Instagram, saves and shares are not published (they are null in the data): read engagement from likes and comments per view instead, and never treat a null rate as zero.",
    );
  });
});

describe("enrichSignature — what the synthesis is told about the account", () => {
  it("Instagram's likes total is null (Instagram publishes none); TikTok's is its number", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    const deps: EnrichDeps = { watchVideo: vi.fn(async () => WATCH_NOTE), fetchSubtitle: vi.fn(async () => null), synthesize: synth };

    await enrichSignature(
      { ...makeInput([makeVideo(0, 10_000, 400, 100)]), profile: { ...makeProfile(), heartCount: 0 }, platform: "instagram" },
      deps,
    );
    await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), deps);

    expect(synth.mock.calls[0]![0].accountStats.heart).toBeNull();
    expect(synth.mock.calls[1]![0].accountStats.heart).toBe(3_200_000);
  });

  it("hands the platform to each watch", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    const deps: EnrichDeps = { watchVideo: watch, fetchSubtitle: vi.fn(async () => null), synthesize: vi.fn(async () => makeSynth()) };

    await enrichSignature({ ...makeInput([makeVideo(0, 10_000, 400, 100)]), platform: "instagram" }, deps);
    await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), deps);

    expect((watch.mock.calls[0] as unknown as unknown[])[3]).toBe("instagram");
    expect((watch.mock.calls[1] as unknown as unknown[])[3]).toBe("tiktok");
  });
});

describe("engagementScore — Instagram publishes no shares or saves", () => {
  it("TikTok: (saves + shares) / views, as before", () => {
    expect(engagementScore(makeVideo(0, 10_000, 400, 100))).toBe(0.05);
  });

  it("a post without shares/saves is ranked on (likes + comments) / views", () => {
    expect(engagementScore(makeReel(0, 1_709_124, 51_371, 354))).toBeCloseTo((51_371 + 354) / 1_709_124, 12);
  });

  it("selectTopVideos orders reels by likes + comments per view (never all tied at 0)", () => {
    const reels = [
      makeReel(0, 10_000, 100, 0), // 0.01
      makeReel(1, 10_000, 900, 50), // 0.095
      makeReel(2, 1_000, 300, 10), // 0.31
      makeReel(3, 10_000, 500, 0), // 0.05
    ];
    expect(selectTopVideos(reels).map((v) => v.platformVideoId)).toEqual(["DgReel2", "DgReel1", "DgReel3", "DgReel0"]);
  });
});

describe("watchContext — the engagement line each watched post carries", () => {
  it("TikTok's line is unchanged", () => {
    expect(watchContext(makeVideo(0, 10_000, 80, 10))).toBe(
      "Engagement: plays=10000 saves=80 shares=10 (saveRate 0.80%, shareRate 0.10%).",
    );
  });

  it("a reel names likes and comments, never saves=null", () => {
    expect(watchContext(makeReel(0, 1_709_124, 51_371, 354))).toBe(
      "Engagement: plays=1709124 likes=51371 comments=354 (likeRate 3.01%, commentRate 0.02%).",
    );
  });

  it("is the line each watch is handed", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    await enrichSignature(
      { ...makeInput([makeReel(0, 1_709_124, 51_371, 354)]), platform: "instagram" },
      { watchVideo: watch, fetchSubtitle: vi.fn(async () => null), synthesize: vi.fn(async () => makeSynth()) },
    );
    expect((watch.mock.calls[0] as unknown as unknown[])[1]).toBe(
      "Engagement: plays=1709124 likes=51371 comments=354 (likeRate 3.01%, commentRate 0.02%).",
    );
  });
});

describe("the synthesis payload — null for what the platform does not publish", () => {
  it("a reel's row: share, save and both rates null, the same keys in the same order", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    await enrichSignature(
      { ...makeInput([makeReel(0, 1_709_124, 51_371, 354)]), platform: "instagram" },
      { watchVideo: vi.fn(async () => WATCH_NOTE), fetchSubtitle: vi.fn(async () => null), synthesize: synth },
    );
    expect(JSON.stringify(synth.mock.calls[0]![0].videos[0])).toBe(
      JSON.stringify({
        play: 1_709_124, like: 51_371, comment: 354, share: null, save: null,
        saveRate: null, shareRate: null, dur: 20, caption: "Reel 0",
      }),
    );
  });

  it("TikTok's row is byte for byte what it was", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), {
      watchVideo: vi.fn(async () => WATCH_NOTE),
      fetchSubtitle: vi.fn(async () => "If you want more views it's called hook alignment"),
      synthesize: synth,
    });
    expect(JSON.stringify(synth.mock.calls[0]![0].videos[0])).toBe(
      JSON.stringify({
        play: 10_000, like: 500, comment: 100, share: 100, save: 400, saveRate: 4, shareRate: 1, dur: 30,
        caption: "Caption 0 #adhd #productivity", subtitleText: "If you want more views it's called hook alignment",
      }),
    );
  });
});
