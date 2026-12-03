import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";

import { FEATURES } from "@/components/marketing/story/feature-blocks";
import { STEPS } from "@/components/marketing/story/how-it-works";
import { NAMED_OUTPUTS } from "@/components/marketing/story/simulation-showcase";
import { Button } from "@/components/ui/button";
import { TRIAL } from "@/lib/pricing";
import { MARKETING_CTA_URL } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { FaqNext } from "./faq-next";
import {
  CLOSE_TITLE,
  FAQ_EYEBROW,
  FAQ_TITLE,
  FEATURES_EYEBROW,
  FEATURES_TITLE,
  HERO_LINE,
  HERO_TITLE,
  OUTPUT_EYEBROW,
  OUTPUT_LINE,
  OUTPUT_TITLE,
  PRICING_EYEBROW,
  PRICING_LINE,
  PRICING_TITLE,
  SEE_HOW,
  SEE_PLANS,
  START,
  STEPS_EYEBROW,
  STEPS_TITLE,
} from "./landing-words";
import { MEASURE, MarketingFooter, MarketingHeader } from "./marketing-chrome";

/**
 * The landing page in the new look (`/` with `NEXT_PUBLIC_NEW_LOOK` on). The legacy page's story in
 * the legacy order, drawn the new way: Inter only, the theme's ground, cards on the surface with the
 * resting shadow, ink actions, no accent but the mark. Server-rendered; the FAQ is the one client leaf.
 *
 * Left out on purpose, against the legacy page: the testimonials and the social-proof strip (the
 * legacy code marks both as fictional placeholders) and the per-plan cards (the plans for sale are
 * changing; the band states the trial from `TRIAL` and leads to /pricing). The screenshots are the
 * legacy captures until the new look is captured.
 */
export function LandingNext() {
  return (
    <>
      <MarketingHeader />
      <main>
        <Hero />

        <Section id="how-it-works" eyebrow={STEPS_EYEBROW} title={STEPS_TITLE}>
          <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <li key={step.n} className="rounded-3xl bg-surface p-6 shadow-[var(--shadow-rest)]">
                <span
                  aria-hidden="true"
                  className="flex size-8 items-center justify-center rounded-full bg-surface-sunken text-meta font-[640] tabular-nums text-foreground"
                >
                  {step.n}
                </span>
                <h3 className="mt-5 text-title font-[640] text-foreground">{step.title}</h3>
                <p className="mt-1.5 text-ui text-foreground-secondary">{step.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="the-simulation" eyebrow={OUTPUT_EYEBROW} title={OUTPUT_TITLE} line={OUTPUT_LINE}>
          <Shot
            src="/images/landing/showcase-read.png"
            alt="A reading: the score, how far the video gets pushed stage by stage, and the Hook, Retention and Shareability levers beneath"
            sizes="(min-width: 1120px) 1056px, 92vw"
          />
          <dl className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {NAMED_OUTPUTS.map((output) => (
              <div key={output.label} className="border-t border-border pt-4">
                <dt className="text-ui font-[640] text-foreground">{output.label}</dt>
                <dd className="mt-1 text-ui text-foreground-secondary">{output.detail}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="features" eyebrow={FEATURES_EYEBROW} title={FEATURES_TITLE}>
          <div className="flex flex-col gap-16 md:gap-24">
            {FEATURES.map((feature, i) => (
              <div
                key={feature.title}
                className={cn(
                  "grid grid-cols-1 items-center gap-6 md:gap-12",
                  // The capture always takes the wider column, whichever side it sits on.
                  i % 2 === 1 ? "md:grid-cols-[3fr_2fr]" : "md:grid-cols-[2fr_3fr]",
                )}
              >
                <div className={cn(i % 2 === 1 && "md:order-2")}>
                  <h3 className="text-heading font-bold text-foreground" style={{ letterSpacing: "-0.025em" }}>
                    {feature.title}
                  </h3>
                  <p className="mt-3 max-w-[40ch] text-ui text-foreground-secondary md:text-lg">{feature.body}</p>
                </div>
                <Shot src={feature.src} alt={feature.alt} sizes="(min-width: 1120px) 620px, 92vw" />
              </div>
            ))}
          </div>
        </Section>

        <Section id="pricing" eyebrow={PRICING_EYEBROW} title={PRICING_TITLE}>
          <div className="rounded-3xl bg-surface p-6 shadow-[var(--shadow-rest)] md:p-10">
            <p className="max-w-[56ch] text-ui text-foreground md:text-lg">{PRICING_LINE}</p>
            <div className="mt-7 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
              <Button asChild variant="primary" size="lg">
                <Link href={MARKETING_CTA_URL}>{START}</Link>
              </Button>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 rounded-md text-ui font-[560] text-foreground-secondary transition-colors hover:text-foreground"
              >
                {SEE_PLANS}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
        </Section>

        <Section id="faq" eyebrow={FAQ_EYEBROW} title={FAQ_TITLE}>
          <FaqNext />
        </Section>

        <section data-section="final-cta" className={cn(MEASURE, "py-24 text-center md:py-32")}>
          <h2
            className="mx-auto max-w-[26ch] text-balance text-3xl font-bold leading-[1.1] text-foreground md:text-5xl"
            style={{ letterSpacing: "-0.04em" }}
          >
            {CLOSE_TITLE}
          </h2>
          <div className="mt-8 flex flex-col items-center gap-3">
            <Button asChild variant="primary" size="lg">
              <Link href={MARKETING_CTA_URL}>{START}</Link>
            </Button>
            <p className="text-meta text-foreground-muted">{TRIAL.microcopy}</p>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </>
  );
}

function Hero() {
  return (
    <section id="hero" className={cn(MEASURE, "scroll-mt-20 pb-8 pt-16 text-center md:pb-12 md:pt-24")}>
      {/* The global h1 tracking is unlayered and beats a utility: set inline (as Home does). */}
      <h1
        className="mx-auto max-w-[16ch] text-balance text-[44px] font-bold leading-[1.02] text-foreground md:text-[72px]"
        style={{ letterSpacing: "-0.05em" }}
      >
        {HERO_TITLE}
      </h1>
      <p className="mx-auto mt-6 max-w-[52ch] text-pretty text-lg text-foreground-secondary md:text-xl">{HERO_LINE}</p>
      <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-5">
        <Button asChild variant="primary" size="lg">
          <Link href={MARKETING_CTA_URL}>{START}</Link>
        </Button>
        <a
          href="#how-it-works"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-ui font-[560] text-foreground-secondary transition-colors hover:text-foreground"
        >
          {SEE_HOW}
          <ArrowDown aria-hidden="true" className="size-4" />
        </a>
      </div>
      <p className="mt-4 text-meta text-foreground-muted">{TRIAL.microcopy}</p>

      {/* The product: the reading on a desktop window, the thread on a phone in front of its corner. */}
      <div className="relative mx-auto mt-14 max-w-[1040px] pb-8 text-left md:mt-20 md:pb-12">
        <div className="w-[90%] md:w-[86%]">
          <Shot
            src="/images/landing/hero-read.png"
            alt="A reading in Attila: a 71 virality score, 62% watch-through, the biggest drop at 0:08, and how far the video gets pushed"
            sizes="(min-width: 1120px) 900px, 90vw"
            ratio="aspect-[16/9]"
            priority
          />
        </div>
        <div className="absolute bottom-0 right-0 w-[20%] min-w-[96px] md:right-6 md:w-[18%]">
          <div className="overflow-hidden rounded-[26px] border-[5px] border-surface bg-surface shadow-[var(--shadow-float)] ring-1 ring-border md:rounded-[32px]">
            <div className="relative aspect-[780/1688] overflow-hidden rounded-[21px] md:rounded-[27px]">
              <Image
                src="/images/landing/phone-thread.png"
                alt="Attila on a phone: a hook card scored Strong, 7 of 10 viewers stopped, with the room's reaction"
                fill
                sizes="(min-width: 768px) 190px, 20vw"
                className="object-cover object-top"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** A section: its anchor, the eyebrow and heading (and a line), then its content. */
function Section({
  id,
  eyebrow,
  title,
  line,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  line?: string;
  children: React.ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn(MEASURE, "scroll-mt-20 py-16 md:py-24")}>
      <div className="mb-10 max-w-[680px] md:mb-14">
        <p className="text-meta font-[560] text-foreground-secondary">{eyebrow}</p>
        <h2
          id={headingId}
          className="mt-2 text-balance text-3xl font-bold leading-[1.1] text-foreground md:text-[44px]"
          style={{ letterSpacing: "-0.04em" }}
        >
          {title}
        </h2>
        {line && <p className="mt-4 text-ui text-foreground-secondary md:text-lg">{line}</p>}
      </div>
      {children}
    </section>
  );
}

/** An app capture in a frame: the surface, the lift shadow (which carries the hairline), radius 24. */
function Shot({
  src,
  alt,
  sizes,
  ratio = "aspect-[16/10]",
  priority = false,
}: {
  src: string;
  alt: string;
  sizes: string;
  ratio?: string;
  priority?: boolean;
}) {
  return (
    <div className="overflow-hidden rounded-3xl bg-surface p-1.5 shadow-[var(--shadow-lift)]">
      <div className={cn("relative overflow-hidden rounded-[18px]", ratio)}>
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover object-top" />
      </div>
    </div>
  );
}
