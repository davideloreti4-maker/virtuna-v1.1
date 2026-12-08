import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { focusOnMount } from "./card-title";

/** A build that ended with no audience and no sentence of the route's own: left longer than it can run (spec §3
 *  "Leaves during the build"), refused, or refused its session twice. Try again runs the same handle; "Use a
 *  different handle" goes back to type another (a handle that keeps failing is not a trap). */
export function BuildFailedCard({ onRetry, onOtherHandle }: { onRetry(): void; onOtherHandle(): void }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="alert" className="text-ui text-foreground">
        {FUNNEL_WORDS.buildFailed.lead}
      </p>
      <Button ref={focusOnMount} variant="primary" size="lg" onClick={onRetry}>
        {FUNNEL_WORDS.buildFailed.retry}
      </Button>
      <Button variant="secondary" size="lg" onClick={onOtherHandle}>
        {FUNNEL_WORDS.buildFailed.otherHandle}
      </Button>
    </div>
  );
}
