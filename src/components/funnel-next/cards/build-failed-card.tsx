import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { focusOnMount } from "./card-title";

/** A build that ended with no audience and no sentence of the route's own: left longer than it can run (spec §3
 *  "Leaves during the build"), refused, or refused its session twice. */
export function BuildFailedCard({ onRetry }: { onRetry(): void }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="alert" className="text-ui text-foreground">
        {FUNNEL_WORDS.buildFailed.lead}
      </p>
      <Button ref={focusOnMount} variant="primary" size="lg" onClick={onRetry}>
        {FUNNEL_WORDS.buildFailed.retry}
      </Button>
    </div>
  );
}
