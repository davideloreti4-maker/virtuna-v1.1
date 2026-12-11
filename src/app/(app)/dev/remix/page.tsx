import { notFound } from "next/navigation";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import type { BlueprintAnswer } from "@/lib/remix/blueprint-answer";
import { buildRemixPageModel } from "@/lib/remix/page-model";
import { TOM_ANSWER, TOM_BLUEPRINT_ID, tomCard } from "@/lib/remix/__tests__/fixtures/tom";
import { DevRemix } from "./dev-remix";

/**
 * /dev/remix — the production remix page's body (`RemixPageView`, remix page task 6) on one real remix: the @tom run
 * (one real `remix_blueprints` row under a made-up id, its three versions and cards, as the page-model tests read
 * it), built by the real `buildRemixPageModel`, with nothing fetched. For looking at it and for captures; nothing here
 * sends anything. Dev-only: the /dev layout opens it in production too (signed in; owner 2026-12-07), and with the new
 * look off it does not exist. (The design variants the owner chose from are local only, at /dev/remix-variants.)
 *
 *   /dev/remix[?ver=0|1|2][&t=<seconds>][&verdict=1]
 *
 * - ver: the version, drawn with that version's own card (as the route reads it); default the fixture card's, 2
 * - t: the clock stands there, paused (else it plays from 0:00 on its own)
 * - verdict=1: adds a projected verdict, for captures
 *
 * Media are the LOCAL design files under `public/sketch-local/tom/` (git-excluded, on the owner's machine only): the
 * beats' stills, the 30 scrub stills and the run's 6 clips (real silent cuts, 2/1/1/4/4/4 s). Anywhere else they do
 * not load, and the page shows its sunken tiles in their place.
 */
const LOCAL = "/sketch-local/tom";

/** The @tom answer with the local media in place of the fixture's paths. Beat-index keyed: beats 1 and 2 have no still. */
const LOCAL_ANSWER: BlueprintAnswer = {
  ...TOM_ANSWER,
  frames: { 0: `${LOCAL}/b0.jpg`, 3: `${LOCAL}/b1.jpg`, 4: `${LOCAL}/b2.jpg`, 5: `${LOCAL}/b3.jpg` },
  scrubFrames: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i, `${LOCAL}/scrub/s${i}.jpg`])),
  clips: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [i, `${LOCAL}/clips/c${i}.mp4`])),
};

/** A DESIGN value, no run behind it: the verdict as Part 2 would store it, for captures only. */
const DESIGN_VERDICT = { provenance: "projected", mode: "end", yours: 47, original: 41 } as const;

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || undefined;

export default async function DevRemixPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!NEW_LOOK_ENABLED) notFound();
  const params = await searchParams;
  const ver = one(params.ver);
  const version = ver === "0" || ver === "1" || ver === "2" ? Number(ver) : undefined;
  const t = one(params.t);
  const startAt = t !== undefined && Number.isFinite(Number(t)) ? Number(t) : null;
  const verdict = one(params.verdict) === "1";

  const card = tomCard((version ?? 2) as 0 | 1 | 2);
  const model = buildRemixPageModel({
    blueprintId: TOM_BLUEPRINT_ID,
    card: verdict ? ({ ...card, verdict: DESIGN_VERDICT } as typeof card) : card,
    answer: LOCAL_ANSWER,
    version,
  });
  return <DevRemix model={model} startAt={startAt} query={{ t: t ?? null, verdict }} />;
}
