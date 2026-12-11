"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";

/**
 * The app's error page on a phone, new look (owner 2026-12-11, the phone pass's item 6): in the Claude app's
 * words, quiet. No icon (the legacy page's red tint was colour used to make it pop), the title 17, the line 15
 * in the secondary colour, the two actions. `md:hidden`: the desktop keeps the legacy page until its own pass.
 */
export function PhoneError({ digest, onRetry }: { digest?: string; onRetry: () => void }) {
  return (
    <div data-part="phone-error" className="flex flex-1 items-center justify-center px-5 py-16 md:hidden">
      <div className="flex flex-col items-center text-center">
        <h2 className="text-lead font-semibold text-foreground">Something went wrong</h2>
        <p className="mt-1.5 text-balance text-ui text-foreground-secondary">This page hit an error. Try again, or head back home.</p>
        {digest && <p className="mt-1 text-meta text-foreground-muted">Error ID: {digest}</p>}
        <div className="mt-6 flex justify-center gap-3">
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
          <Button variant="secondary" asChild>
            <Link href="/home">Home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
