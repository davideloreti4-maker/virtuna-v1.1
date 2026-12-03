import type { Metadata } from "next";
import Link from "next/link";
import { House } from "@phosphor-icons/react/dist/ssr";

import { AuthFrame } from "@/components/auth-next/auth-frame";
import { AuthHeading } from "@/components/auth-next/auth-parts";
import { Button } from "@/components/ui/button";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

// Without it the tab of a dead link carried the marketing page's title.
export const metadata: Metadata = { title: "Page not found | Attila" };

/**
 * Global 404 page, rendered by Next.js for any unmatched route (the root layout provides the
 * `<html><body>` wrapper).
 *
 * New look: the signed-out frame (the lockup at the top left, which leads to the public page) and one
 * action. It opens the app: a signed-in creator lands on Home, anyone else on sign in. The old "Go
 * home" led a signed-in creator out of the app, to the marketing page.
 *
 * Flag off: the flat-warm charcoal page, as it was.
 */
export default function NotFound() {
  if (NEW_LOOK_ENABLED) {
    return (
      <AuthFrame>
        <AuthHeading title="This page doesn't exist" line="The link may be old, or the address has a typo." />
        <div className="flex justify-center">
          <Button variant="primary" size="md" asChild>
            <Link href="/home">Open Attila</Link>
          </Button>
        </div>
      </AuthFrame>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4">
      <h1 className="text-6xl font-bold tracking-tight text-foreground-muted">
        404
      </h1>
      <p className="text-lg text-foreground-secondary">
        Page not found
      </p>
      <p className="max-w-md text-center text-sm text-foreground-muted">
        The page you&apos;re looking for doesn&apos;t exist or has been moved.
      </p>
      <Button variant="primary" className="mt-4" asChild>
        <Link href="/">
          <House className="h-4 w-4" />
          Go home
        </Link>
      </Button>
    </div>
  );
}
