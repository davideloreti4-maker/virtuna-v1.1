"use client";

import { useEffect } from "react";
import { Warning, ArrowClockwise, House } from "@phosphor-icons/react";
import Link from "next/link";

import { PhoneError } from "@/components/shell/phone-error";
import { Button } from "@/components/ui/button";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { cn } from "@/lib/utils";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app-error]", error);
  }, [error]);

  // A phone in the new look gets its own page (`PhoneError`); this one stays the desktop's, and the flag-off page.
  const phone = NEW_LOOK_ENABLED && <PhoneError digest={error.digest} onRetry={reset} />;
  return (
    <>
    {phone}
    <div className={cn("flex flex-1 items-center justify-center px-4 py-16", NEW_LOOK_ENABLED && "max-md:hidden")}>
      <div className="max-w-md text-center">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-xl border border-white/[0.06] bg-error/10">
          <Warning className="h-7 w-7 text-error" />
        </div>
        <h2 className="text-lg font-semibold text-foreground">
          Something went wrong
        </h2>
        <p className="mt-2 text-sm text-foreground-secondary">
          This page hit an error. Try again, or head back home.
          {error.digest && (
            <span className="mt-1 block text-xs text-foreground-muted">
              Error ID: {error.digest}
            </span>
          )}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button variant="primary" size="sm" onClick={reset}>
            <ArrowClockwise className="h-4 w-4" />
            Try again
          </Button>
          <Button variant="secondary" size="sm" asChild>
            <Link href="/home">
              <House className="h-4 w-4" />
              Home
            </Link>
          </Button>
        </div>
      </div>
    </div>
    </>
  );
}
