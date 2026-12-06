import Link from "next/link";
import type { Metadata } from "next";

import { ComingSoonNext } from "@/components/marketing/next/coming-soon-next";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

export const metadata: Metadata = {
  title: "Coming Soon | Attila",
  description: "This page is under construction. Check back later.",
};

/**
 * Coming Soon page for unbuilt routes (Pricing, Blog, etc.)
 * Minimal, centered design matching the dark theme.
 */
export default function ComingSoonPage() {
  if (NEW_LOOK_ENABLED) return <ComingSoonNext />;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <div className="text-center">
        <h1 className="text-4xl font-normal text-foreground md:text-5xl">
          Coming Soon
        </h1>
        <p className="mt-4 text-lg text-foreground-muted">
          This page is under construction. Check back later.
        </p>
        <Link
          href="/"
          className="mt-8 inline-block rounded bg-action px-6 py-3 text-sm font-medium text-action-foreground transition-colors hover:bg-action/90"
        >
          Go back home
        </Link>
      </div>
    </main>
  );
}
