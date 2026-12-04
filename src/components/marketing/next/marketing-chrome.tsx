import Link from "next/link";

import { MavenLogo } from "@/components/brand/maven-logo";
import { Button } from "@/components/ui/button";
import { NAV_LINKS } from "@/lib/nav";
import { LOGIN_URL, MARKETING_CTA_URL } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { COMPANY, HOME_LABEL, NAV_LABEL, SIGN_IN, START } from "./landing-words";

/** The page measure every new-look marketing section sits in. */
export const MEASURE = "mx-auto w-full max-w-[1120px] px-5 md:px-8";

/**
 * The new-look marketing header: the lockup, the page's anchors (desktop), Sign in and the one ink
 * action. Sticky on the page's own ground with a hairline under it; no glass, no client code (on a
 * phone the anchors are left out: the page is one scroll, and the action is what matters there).
 */
export function MarketingHeader({ anchors = true }: { anchors?: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <nav aria-label={NAV_LABEL} className={cn(MEASURE, "flex h-16 items-center gap-6")}>
        <Link href="/" aria-label={HOME_LABEL} className="shrink-0 rounded-md text-foreground">
          <MavenLogo size={18} />
        </Link>
        {anchors && (
          <ul className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="rounded-lg px-2.5 py-1.5 text-meta font-[560] text-foreground-secondary transition-colors hover:bg-hover hover:text-foreground"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Link
            href={LOGIN_URL}
            className="rounded-lg px-3 py-2 text-meta font-[560] text-foreground-secondary transition-colors hover:bg-hover hover:text-foreground"
          >
            {SIGN_IN}
          </Link>
          <Button asChild variant="primary" size="sm">
            <Link href={MARKETING_CTA_URL}>{START}</Link>
          </Button>
        </div>
      </nav>
    </header>
  );
}

/** The foot: the lockup and the company that signs it. Only links that lead somewhere. */
export function MarketingFooter() {
  return (
    <footer className="border-t border-border">
      <div className={cn(MEASURE, "flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between")}>
        <Link href="/" aria-label={HOME_LABEL} className="w-fit rounded-md text-foreground">
          <MavenLogo size={16} />
        </Link>
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="text-meta text-foreground-secondary transition-colors hover:text-foreground">
                {link.label}
              </a>
            </li>
          ))}
          <li>
            <Link href={LOGIN_URL} className="text-meta text-foreground-secondary transition-colors hover:text-foreground">
              {SIGN_IN}
            </Link>
          </li>
        </ul>
        <p className="text-meta text-foreground-muted">
          &copy; {new Date().getFullYear()} {COMPANY}
        </p>
      </div>
    </footer>
  );
}
