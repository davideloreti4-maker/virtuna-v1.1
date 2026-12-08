import { Button } from "@/components/ui/button";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.lens;

/** Card 3 (spec §1): the build's goal ("More views" → grow, "More sales" → sell); the build starts with it. */
export function LensCard({ onAnswer }: { onAnswer(lens: IntentLens): void }) {
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title}</CardTitle>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={() => onAnswer("grow")}>
          {w.views}
        </Button>
        <Button variant="secondary" size="lg" onClick={() => onAnswer("sell")}>
          {w.sales}
        </Button>
      </div>
    </div>
  );
}
