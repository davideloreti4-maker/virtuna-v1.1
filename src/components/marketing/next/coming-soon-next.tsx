import Link from "next/link";

import { Button } from "@/components/ui/button";

import { BACK_HOME, COMING_SOON_LINE, COMING_SOON_TITLE } from "./landing-words";
import { MarketingHeader } from "./marketing-chrome";

/** /coming-soon in the new look: the marketing header (no anchors: they belong to /), one sentence. */
export function ComingSoonNext() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <MarketingHeader anchors={false} />
      <main className="flex flex-1 flex-col items-center justify-center px-5 pb-[12vh] text-center">
        <h1 className="text-3xl font-bold text-foreground md:text-[44px]" style={{ letterSpacing: "-0.04em" }}>
          {COMING_SOON_TITLE}
        </h1>
        <p className="mt-3 text-ui text-foreground-secondary md:text-lg">{COMING_SOON_LINE}</p>
        <Button asChild variant="secondary" size="md" className="mt-8">
          <Link href="/">{BACK_HOME}</Link>
        </Button>
      </main>
    </div>
  );
}
