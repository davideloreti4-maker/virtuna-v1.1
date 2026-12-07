import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.isItYou;

/** Card 2 (spec §1): their own account (a `personal` build) or a creator they look up to (`target`). */
export function IsItYouCard({ handle, onAnswer }: { handle: string; onAnswer(isOwn: boolean): void }) {
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title(handle)}</CardTitle>
      <Button variant="primary" size="lg" onClick={() => onAnswer(true)}>
        {w.yes}
      </Button>
      <Button variant="secondary" size="lg" onClick={() => onAnswer(false)}>
        {w.no}
      </Button>
    </div>
  );
}
