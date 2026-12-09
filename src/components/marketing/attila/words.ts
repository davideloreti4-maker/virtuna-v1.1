// src/components/marketing/attila/words.ts
/** The page's three anchors: the header's and the footer's. */
const NAV = [{ label: "Platform", href: "#steal" }, { label: "Pricing", href: "#price" }, { label: "Questions", href: "#questions" }] as const;

/**
 * What Attila is, in one line: the category it names, not a rank in one ("#1", "best" and "first" are claims the page
 * cannot back and ad policy rejects). Above the headline, in the page's title and beside the footer's lockup.
 */
const BRAND_LINE = "The audience simulator for creators";

/** The hero's line after its creator's handle (WORDS.hero.sub). */
const subAfter = (followers: string, views: string) => `had ${followers} followers when one video hit ${views} views.`;

/** Every word on the landing except prices (those: price-words.ts). A copy change is a change to this file only. */
export const WORDS = {
  brand: { line: BRAND_LINE },
  meta: {
    title: "Attila: the audience simulator for creators",
    description: "Attila turns your account into 1,000 simulated viewers in about two minutes. Play them your video, see who scrolls, when and why, and fix it first.",
  },
  header: { nav: NAV, signIn: "Sign in", home: "Attila home", navLabel: "Main" },
  // The bar over the header (top-bar.tsx; owner 2026-12-09: "undeniable trust and conversion booster", proof + offer
  // picked over "The #1 audience simulation app", a rank the page cannot back): the owner's dataset, counting up as the
  // headline's figure did (count-up.tsx), `after` it, then the action (price-words.ts barAction). `label` names the bar
  // for a screen reader.
  bar: { label: "Try Attila", after: "videos analyzed" },
  // The page's one action says the price ("Try for $1": priceWords().headerAction; owner 2026-12-08: short). Signed in, it opens the app.
  action: { open: "Open Attila" },
  /**
   * The hero (owner 2026-12-07, v2; the headline and no pill over it 2026-12-09): the headline in the full tone with
   * "1,000 viewers" in the accent, its end in the quiet grey, then a real post opened by TikTok's icon (VolumeReel's "Pingo
   * AI" line) and its creator's @, the action, the pair under it (flop-to-viral.tsx, its words `flop` below), then the
   * strip of real posts (formats.tsx). Every figure and the handle come from scale.ts, ledger-data.ts or
   * cover-row-data.ts; these are the words around them.
   */
  hero: {
    // the headline (owner 2026-12-09, second pass): what the visitor does, test the video on the simulated viewers, before
    // posting; no promise. `titleHot`, its end, in the accent the live count had (hero.module.css .hot); a no-break
    // space holds "1,000 viewers" on one line. `titleEnd` in the quiet grey, on its own line. The 1,000 is scale.ts's
    // viewersPerTest (words.test.ts checks it).
    title: "Test your video on 1,000\u00a0viewers",
    titleHot: "1,000\u00a0viewers",
    titleEnd: "before you post it.",
    // the line under the headline, opened by the platform's icon: a real post from the ledger (its first row), named by
    // its creator's @ (owner 2026-12-07; ledger-data.ts handleOf), and its one fact (the clean-UX pass, owner
    // 2026-12-08, cut "Stop guessing. Steal what already works…": the close says it). Not "simulated": she never used
    // Attila. `line` is the whole line; `after` is what follows the handle, which the hero sets apart.
    sub: {
      line: (handle: string, followers: string, views: string) => `${handle} ${subAfter(followers, views)}`,
      after: subAfter,
    },
    // the icon's name for a screen reader
    platform: "TikTok",
    // the second button, beside the action (wide only): the app's story under the hero (section 1, #steal)
    demo: "See how it works",
    // over the app's window: what it shows, and what the visitor does with it, before posting (owner 2026-12-08). One
    // headline in two tones, as every other section's (owner 2026-12-08: "match the other sections"): the line that
    // stood under it is its grey half
    clone: {
      title: "Your audience, cloned.",
      titleEnd: "Test your video on them before you post.",
    },
  },
  // The handle field beside the action (handle-start.tsx). It is optional: an empty field starts the same setup.
  // The audience is built from a TikTok account today, so the field says TikTok where a visitor can see it.
  handle: { label: "Your TikTok handle", placeholder: "yourtiktok", at: "@" },
  // The logo wall (band.tsx): the small word over each cell's name. Which cells there are, and which are live, is
  // logos.ts's (a model is on the page only while the code calls it).
  wall: { platform: "Made for", model: "Built on", company: "A product of" },
  // The trust line under the hero's button (trust.tsx): a few creators' faces, five stars, the score and where it is
  // read. Its entry is proof-data.ts's; `mock` is the mark every entry that is not real yet carries, wherever it shows.
  trust: {
    stars: "5 stars",
    line: (score: string, n: string, source?: string) => `${score} · ${n} reviews${source ? ` on ${source}` : ""}`,
    // the visible mark on every mock entry, in every environment (owner 2026-12-08: "Example")
    mock: "Example",
  },
  // The strip under the hero's button (formats.tsx; owner 2026-12-08): real viral posts from the library, each with its
  // views and its creator's @ (read from its link). A true heading: these creators are not shown as Attila's users, and
  // the line under the row says so.
  formats: {
    // over the strip, after the library's views as counted (scale.ts SCALE.views, "41.7B"): owner 2026-12-08, in place of
    // "Formats that blew up"; the line under the strip ("Their creators have no connection to Attila") went (owner)
    title: "views generated by creators",
    see: (handle: string, views: string) => `${handle}’s post, ${views} views, on TikTok`,
  },
  // The pair under the hero's button (flop-to-viral.tsx; owner 2026-12-09, the approved sketch): one creator's same hook
  // posted twice, the post that flopped beside the one that went viral, each with Attila's read of it. The views, the
  // clips and the @ are hers, shown with her OK (flop-to-viral-data.ts); the score, the line and the count read off it
  // are illustrative, shown with no tag since the owner removed it (2026-12-09). Never "before"/"after": the 2M post was
  // posted first.
  flop: {
    views: (n: string) => `${n} views`,
    flopped: "Flopped",
    viral: "Went viral",
    /**
     * a card's name for a reader, with what its live count shows as one figure (the count itself is unsaid: it changes
     * every frame): "The 604-view video: 290 of 1,000 simulated viewers stayed"
     */
    card: (n: string, stayed: string, total: string) => `The ${n}-view video: ${stayed} of ${total} simulated viewers stayed`,
    /** its clip's name: "@meals.with.sierra’s video with 604 views" */
    video: (handle: string, n: string) => `${handle}’s video with ${n} views`,
    /** after the score, in the quiet grey (no "Score" label) */
    outOf: "/100",
    /** under the line's end: the share still watching at the clip's end */
    stayed: (pct: number) => `${pct}% stayed`,
    /** after the live count under the scenes, in the muted grey: "742" then "/1,000 watching" (owner 2026-12-09) */
    watching: (total: string) => `/${total} watching`,
  },
  // Section 1 (steal/steal.tsx): the app's own screens, from a viral video to her own hook, tested. The window's words
  // are the app's (steal-screens.tsx); these are the page's around it.
  steal: {
    title: "Steal what blew up.",
    titleEnd: "Make it yours. Test it first.",
    label:
      "Attila on a phone, with an example account: Discover’s outliers, a video with 10 times its creator’s usual views, Remix this, then a new chat where the remix card gives her own hook. She tests the hook on her viewers: 64 of 100 would stop to watch.",
  },
  // Section 2 (viewers.tsx): the app's Audience page for the example account.
  viewers: {
    title: "Your 1,000 viewers.",
    titleEnd: "From your account.",
  },
  // Section: results (results.tsx). One card per creator; the entries are proof-data.ts's. The title says the days
  // when every card took the same number of them, and a span that is true of all of them when they differ.
  results: {
    // owner 2026-12-08: a video with a few hundred views, then one with millions, as VolumeReel's "These reactions
    // already went viral."; the difference named: the second was tested first
    title: "Same creator.",
    titleEnd: "Only one was tested first.",
    guessed: "Posted on a guess",
    tested: "Tested first",
    views: "views",
    see: "See the account",
    /** a stand-in video's name for a reader: "@maya-eats-cheap’s video posted on a guess, 214 views" */
    video: (handle: string, which: string, views: string) => `${handle}’s video ${which.toLowerCase()}, ${views} views`,
    cards: "Results",
    card: (i: number, n: number) => `${i} of ${n}`,
  },
  // Creators printing views by remixing (remixers.tsx; owner 2026-12-08: "These creators are printing views,
  // remixing viral videos", VolumeReel's viral post beside its remake). Their own public posts (remixers-data.ts).
  remixers: {
    // owner 2026-12-08: "these creators are printing millions" (of views: every remix shown has 2.3M plays or more)
    title: "These creators are printing millions.",
    titleEnd: "Remixing viral videos.",
    tabs: "Creators",
    followers: (n: string) => `${n} followers`,
    /** a switcher tab's name for a reader: "Nick DiGiovanni, 13.8M followers" */
    tab: (name: string, followers: string) => `${name}, ${followers} followers`,
    original: "Viral post",
    remix: "Remix",
    /** a side's name for a reader: "@natures_food’s viral post, 6.8M plays, on TikTok" */
    see: (handle: string, label: string, plays: string) => `${handle}: ${label.toLowerCase()}, ${plays} plays, on TikTok`,
  },
  // The founder (founder.tsx): the entry is proof-data.ts's.
  founder: {
    title: "I tested it on my own accounts first.",
  },
  offer: {
    // No "free setup" or "built before you pay" line anywhere (owner 2026-12-08: "just don't use the line at all"; it is
    // true only once funnel v2 is live).
    /** the way out, as every line of terms ends */
    cancel: "Cancel anytime",
    // The offer card (offer.tsx; owner page sketch round 2, Spotify's way of saying a trial): the dollar, its days and
    // what it holds, what follows in one sentence, what you get, then the plan rows and one button. The prices and
    // counts are pricing's (price-words.ts `card`).
    // the offer's headline (owner 2026-12-08: "the headline is bad"; no counts): the promise, then the price in grey
    title: "Know before you post.",
    titleEnd: (price: string) => `Start for ${price}.`,
    // The offer's plan cards (offer-card.tsx; owner 2026-12-08: "the standard for SaaS", to convert the TikTok and
    // Instagram traffic): one card per plan, stacked on a phone, each with who it is for, its monthly price, its usage,
    // its own $1 button and its terms under it; then what every plan includes. No test or credit amounts anywhere.
    card: {
      /** the plan switcher's name for a screen reader: the pills over the cards on a phone (offer-card.tsx) */
      pick: "Plans",
      /** who each plan is for, by its id in pricing: one line on a phone's card */
      who: {
        starter: "For creators posting a few times a week",
        pro: "For creators who post every day",
        studio: "For agencies running several accounts",
      },
      per: "/month",
      /** a card's button: short, its plan and the trial's price (owner 2026-12-08: "Try for $1") */
      action: (plan: string, trial: string) => `Try ${plan} for ${trial}`,
      /** inside the button, under its words (Opus Clip's "No credit card required"): the way out */
      sub: "Cancel anytime",
      /** under the button: what is paid today, then what after the trial */
      terms: (trial: string, days: number, price: string) => `${trial} for ${days} days, then ${price}/month`,
      /**
       * The list's first line after its figure in bold: the plan's usage as a multiple of Creator's (price-words.ts
       * USAGE_MULTIPLE), Claude's way ("5x more usage than Pro"). Creator's own is just "usage".
       */
      usage: (multiple: number, base: string) => (multiple === 1 ? "usage" : `more usage than ${base}`),
      audience: (viewers: string) => `Your ${viewers} viewers, built from your account`,
      scroll: "See where they scroll away, before you post",
      library: (videos: string) => `${videos} viral videos to steal from`,
      make: "Remixes, hooks and scripts",
    },
    // What the same help costs elsewhere (price.tsx Anchor, struck). The last fact has no price of its own: the row
    // says Attila's (`priceWords().costLast`, the trial offer).
    costTitle: "What the same help costs",
    cost: [
      { what: "A content strategist", price: "$150–300 an hour" },
      { what: "A scriptwriter", price: "$50–200 a script" },
      { what: "An account audit", price: "$50–250" },
      { what: "Your audience’s reaction before you post", price: null },
    ],
    costLastName: "Attila",
    // The plan cards (price-words.ts builds them). Plan names, prices, credit counts and savings come from pricing:
    // the functions take them as they are shown ("1,500", "$189", "Creator"). A card says what a plan gives in the
    // creator's unit (videos tested), then the credits behind it and one way to spend them.
    plans: {
      per: "a month",
      /** Who each plan is for, by its id in pricing (pricing's own taglines are the app's words). */
      who: {
        starter: "For creators posting a few times a week.",
        pro: "For creators who post every day.",
        // one login holds an audience per account (the app's Audience page: "New audience", "Another creator")
        studio: "For agencies and creators running several accounts.",
      },
      /** under a monthly price: when it starts to bill */
      afterTrial: (trial: string) => `Billed monthly, after your ${trial} trial`,
      /** what a plan gives, in the one unit the page counts in: the figure's unit, and an unlimited plan's two */
      tested: "videos tested a month",
      unlimited: "Unlimited",
      testedUpTo: (perDay: string) => `videos tested, up to ${perDay} a day`,
      /** the quiet line under the figure: the credits behind it */
      credits: (credits: string) => `${credits} credits a month. Spend them on tests, remixes, scripts and hooks.`,
      creditsADay: (credits: string) => `No monthly limit. Up to ${credits} credits a day for tests, remixes, scripts and hooks.`,
      /** one way to spend them (a month's credits; an unlimited plan's day), each count over its name */
      mixMonth: "One month could be",
      mixDay: "One day could be",
      mix: {
        tests: (n: number) => (n === 1 ? "test" : "tests"),
        remixes: (n: number) => (n === 1 ? "remix" : "remixes"),
        scripts: (n: number) => (n === 1 ? "script" : "scripts"),
      },
      /** under a card's button: that plan's terms (the way out, `cancel`, follows) */
      terms: (trial: string, price: string) => `${trial} today, then ${price} a month.`,
      includedTitle: "What’s included",
      plusTitle: (plan: string) => `Everything in ${plan}, plus:`,
      // the first card's list: what every plan includes, a line each (the counts are scale.ts's). The box above the
      // cards says the same things as the trial gets them, with their notes; here they are the plan's.
      everyPlan: {
        audience: (viewers: string) => `Your ${viewers} simulated viewers`,
        tests: "Who leaves, at which second, and why",
        library: (videos: string) => `The library of ${videos} viral videos`,
        make: "Scripts, hooks and remixes",
        strategist: "Strategist chat, no credits",
      },
      /** what a higher plan adds: a whole multiple of the plan before it, or the difference when it is not whole */
      moreTimes: (times: number, tests: string) => `${times}× the videos tested: ${tests} a month`,
      moreTests: (more: string, plan: string) => `${more} more videos tested a month than ${plan}`,
      // an unlimited plan after a counted one says both in the same unit, so the step up can be read off the line
      noLimitVs: (perDay: string, plan: string, tests: string) => `Up to ${perDay} videos tested a day. ${plan} has ${tests} a month.`,
      noLimit: (perDay: string) => `No monthly limit: up to ${perDay} videos tested a day`,
      prioritySupport: "Priority support",
      dedicatedSupport: "Dedicated support",
      /** shown only while price-words.ts TEAM_SEATS_LIVE is true */
      seats: (n: string) => `${n} seats for your team`,
      yearly: {
        name: "Yearly",
        saving: (amount: string) => `Save ${amount}`,
        tagline: (plan: string) => `The ${plan} plan, paid once a year.`,
        billedToday: (price: string) => `${price} billed today`,
        action: "Pay yearly",
        /** under the year's button, where a monthly card says its trial terms */
        terms: "No trial. The year starts today.",
        less: (amount: string, plan: string) => `${amount} less than twelve months of ${plan}`,
        refill: (credits: string) => `Your ${credits} credits refill every month`,
      },
    },
    // The compare table (price-words.ts fills in the numbers).
  },
  questions: {
    title: "Questions",
    // Five, in the order a visitor asks (owner page sketch, round 2): what happens after the trial (pricing's: questions.tsx
    // puts it first), whether it can be right, "stealing", a small account (its numbers are the ledger's), Instagram.
    canItTell: {
      q: "Can it really tell how my video will do?",
      a: "It can’t tell you how many views you’ll get. Nobody can. It shows the seconds where viewers like yours are likely to scroll, and why, so you can fix them before you post. Test a video you’ve already posted and check it against your own analytics.",
    },
    stealing: {
      q: "Is it really stealing?",
      a: "You take the format: the hook’s shape, the beats, the edit. The words and the video are yours, made for your niche.",
    },
    small: {
      q: "My account is small or new.",
      a: (followers: string, views: string) => `Small is fine: Attila builds from whatever you’ve posted. And small accounts do break out: one post in the library got ${views} views from an account with ${followers} followers.`,
    },
    // the audience is still built from a TikTok account (Instagram parity PR 2 is not merged): say only what is true
    instagram: {
      q: "Does it work for Instagram?",
      a: "Yes for Reels: the library has them, and you can test one from its link. Your 1,000 viewers are built from a TikTok account today.",
    },
  },
  // The close (close.tsx): three short lines, then the button alone (owner 2026-12-08: no field, no terms line).
  close: {
    title: "Stop guessing.",
    titleEnd: (price: string) => ["Steal what works.", `Test it for ${price}.`] as const,
  },
  // the pause control's label while the page plays / while it is paused (pause-control.tsx)
  pause: { pause: "Pause animation", play: "Play animation" },
  // The footer: the header's anchors, then Sign in (the header's words and href), a hairline, the © line.
  // `links` are legal pages, only pages the app has (words.test.ts checks). On 2026-12-04 there is no /privacy, /terms
  // or imprint page; add { label: "Privacy", href: "/privacy" } etc. in the pull request that adds the page.
  footer: {
    copyright: "© 2026 Attila Labs",
    nav: NAV,
    navLabel: "Footer",
    links: [] as readonly { label: string; href: string }[],
  },
} as const;
