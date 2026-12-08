import { Button } from "@/components/ui/button";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.platform;

/** Card 1 (owner 2026-12-08: the landing asks for the @ only): where the handle is, when the landing's field could not
 *  tell (a bare @; a pasted profile link names its site and never shows this card). Drawn as card 2's two answers. */
export function PlatformCard({ handle, onAnswer }: { handle: string; onAnswer(platform: FunnelPlatform): void }) {
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title(handle)}</CardTitle>
      <Button variant="primary" size="lg" onClick={() => onAnswer("tiktok")}>
        {w.tiktok}
      </Button>
      <Button variant="secondary" size="lg" onClick={() => onAnswer("instagram")}>
        {w.instagram}
      </Button>
    </div>
  );
}
