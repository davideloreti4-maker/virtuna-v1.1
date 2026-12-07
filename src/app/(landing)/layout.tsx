import "@/fonts/app";
import "@/fonts/landing";
import "./landing.css";

/**
 * (landing) route group — the cold-traffic trial funnel.
 *
 * Deliberately isolated from BOTH existing marketing surfaces: `(marketing)` is
 * the considered-visitor site and `(offer)` is the older /go funnel. This group
 * shares no components with either, so a change made for paid social can never
 * regress a page someone arrived at from a Google search.
 *
 * FONTS. The root layout loads Inter + Newsreader for the app; this group loads
 * its own display and mono faces on top (src/fonts/landing.ts, self-hosted like
 * the rest — see src/fonts/app.ts). Their CSS custom properties are scoped to
 * the `.lp` wrapper below, so no app route draws text in them. (In production
 * Turbopack merges every next/font stylesheet into one global chunk, so the
 * faces are declared everywhere and `/` preloads their latin files — measured
 * 2026-12-07, the same with Google-hosted and self-hosted files.) Inter and
 * Newsreader are imported again so this group renders on its own.
 */

export default function LandingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="lp">
      {/*
        Scroll-reveal safety net. `.lp-reveal` only hides itself once the client
        observer has armed it, so a JS failure already leaves the page readable —
        this covers the narrower case where the arming class lands but the
        observer never fires (an old browser without IntersectionObserver).
        Four lines to rule out "the ad landed and the page was blank".
      */}
      <noscript>
        <style>{`.lp-reveal{opacity:1!important;transform:none!important}`}</style>
      </noscript>
      {children}
    </div>
  );
}
