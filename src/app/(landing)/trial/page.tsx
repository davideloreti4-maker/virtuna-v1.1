import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Hero } from "@/components/landing/hero";
import { Nav } from "@/components/landing/nav";
import { StickyBar } from "@/components/landing/sticky-bar";
import { Logos } from "@/components/landing/sections/logos";
import { Problem } from "@/components/landing/sections/problem";
import { HowItWorks } from "@/components/landing/sections/how-it-works";
import { Features } from "@/components/landing/sections/features";
import { Proof } from "@/components/landing/sections/proof";
import { Testimonials } from "@/components/landing/sections/testimonials";
import { Pricing } from "@/components/landing/sections/pricing";
import { Guarantee } from "@/components/landing/sections/guarantee";
import { Faq } from "@/components/landing/sections/faq";
import { FinalCta, Footer, FounderNote } from "@/components/landing/sections/closing";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { homeWithQuery } from "@/lib/landing/redirect-home";

export const metadata: Metadata = {
  title: "Attila — Find the second they scroll away, before you post",
  description:
    "Attila simulates how a thousand viewers react to your video second by second, then hands back the exact frame they drop at and the cut that fixes it. $1 for 3 days.",
};

/**
 * /trial — the cold-traffic trial page. Single scroll, one ask ($1), sections
 * ordered as an argument: claim → credibility → pain → mechanism → capability
 * → proof → voices → price → risk → objections → person → ask.
 */
export default async function TrialPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // New look: this door leads to the landing at /, keeping the query (ref, src). Flag off: as before.
  if (NEW_LOOK_ENABLED) redirect(homeWithQuery(await searchParams));

  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Logos />
        <Problem />
        <HowItWorks />
        <Features />
        <Proof />
        <Testimonials />
        <Pricing />
        <Guarantee />
        <Faq />
        <FounderNote />
        <FinalCta />
      </main>
      <Footer />
      <StickyBar />
    </>
  );
}
