import { Button } from "@/components/ui/button";
import type { CalibrationStage } from "@/lib/audience/calibration";
import { CALIBRATION_STAGE_NAME } from "@/lib/audience/calibration-stages";
import { stepsOf, type BuildState } from "@/lib/audience-next/build-state";
import type { FunnelEvidence } from "@/lib/funnel-next/build";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { formatCount } from "@/lib/result/count";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.building;
const COVERS = 4;
/** The server's step name (it keys the build's state) → its stage, so the card says each step for the path. */
const STAGE_OF = new Map(Object.entries(CALIBRATION_STAGE_NAME).map(([stage, name]) => [name, stage as CalibrationStage]));
const stepWords = (name: string, isOwn: boolean) => {
  const stage = STAGE_OF.get(name);
  return stage ? w.steps[stage](isOwn) : name;
};

/** Card 4 (spec §1): their picture, name, followers and latest covers from the stream's evidence, and the
 *  ring's stages (the server's steps, said for the path: "their" on the creator's). A failure that is ours: the
 *  route's sentence, Try again, and "Use a different handle". */
export function BuildingCard({
  handle,
  isOwn,
  state,
  evidence,
  ours,
  onRetry,
  onOtherHandle,
}: {
  handle: string;
  isOwn: boolean;
  state: BuildState | null;
  evidence: FunnelEvidence | null;
  ours: string | null;
  onRetry(): void;
  onOtherHandle(): void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title(handle, isOwn)}</CardTitle>
      {evidence ? (
        <div className="flex items-center gap-3">
          {evidence.picture && (
            // eslint-disable-next-line @next/next/no-img-element -- the scraped picture, as the building view draws it
            <img src={evidence.picture} alt="" className="h-12 w-12 shrink-0 self-start rounded-full bg-surface-sunken object-cover" />
          )}
          <div className="min-w-0">
            {evidence.name && <p className="truncate text-[17px] font-[640] text-foreground">{evidence.name}</p>}
            {evidence.followers !== null && (
              <p className="text-ui tabular-nums text-foreground-secondary">{`${formatCount(evidence.followers)} ${w.followers}`}</p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-ui text-foreground-secondary">{w.reading(handle)}</p>
      )}
      {evidence && evidence.covers.length > 0 && (
        <div className="flex gap-2">
          {evidence.covers.slice(0, COVERS).map((c, i) => (
            // Two videos can share a cover address: the place keeps their keys apart. `self-start`: a flex item with
            // an aspect ratio otherwise stretches to its row.
            <div key={`${i}:${c}`} className="relative aspect-[9/16] w-[64px] shrink-0 self-start overflow-hidden rounded-lg bg-surface-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element -- the scraped covers */}
              <img src={c} alt="" className="absolute inset-0 h-full w-full object-cover" />
            </div>
          ))}
        </div>
      )}
      {state && !ours && (
        <ol className="flex flex-col gap-1.5 text-ui">
          {stepsOf(state).map((s) => (
            <li key={s.name} className={s.at === "next" ? "text-foreground-muted" : "text-foreground"} aria-current={s.at === "now" ? "step" : undefined}>
              {stepWords(s.name, isOwn)}
            </li>
          ))}
        </ol>
      )}
      {ours && (
        <>
          <p role="alert" className="text-ui text-foreground">
            {ours}
          </p>
          <Button variant="primary" size="lg" onClick={onRetry}>
            {FUNNEL_WORDS.buildFailed.retry}
          </Button>
          <Button variant="secondary" size="lg" onClick={onOtherHandle}>
            {FUNNEL_WORDS.buildFailed.otherHandle}
          </Button>
        </>
      )}
    </div>
  );
}
