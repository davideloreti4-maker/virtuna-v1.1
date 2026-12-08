import { Button } from "@/components/ui/button";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.platform;

/** Card 1 (owner 2026-12-08: the landing asks for the @ only): where the handle is, when the landing's field could not
 *  tell (a bare @; a pasted profile link names its site and never shows this card). Two equal answers side by side, as
 *  the lens card draws its two: neither site is the default, so neither gets the filled button. */
export function PlatformCard({ handle, onAnswer }: { handle: string; onAnswer(platform: FunnelPlatform): void }) {
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title(handle)}</CardTitle>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={() => onAnswer("tiktok")}>
          {w.tiktok}
        </Button>
        <Button variant="secondary" size="lg" onClick={() => onAnswer("instagram")}>
          {w.instagram}
        </Button>
      </div>
    </div>
  );
}
