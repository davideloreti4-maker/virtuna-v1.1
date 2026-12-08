// src/components/marketing/attila/words.ts
/** The page's three anchors: the header's and the footer's. */
const NAV = [{ label: "Platform", href: "#steal" }, { label: "Pricing", href: "#price" }, { label: "Questions", href: "#questions" }] as const;

/**
 * What Attila is, in one line: the category it names, not a rank in one ("#1", "best" and "first" are claims the page
 * cannot back and ad policy rejects). Above the headline, in the page's title and beside the footer's lockup.
 */
const BRAND_LINE = "The audience simulator for creators";

/** The hero's line after its creator's handle (WORDS.hero.sub). */
const subAfter = (followers: string, views: string) =>
  `had ${followers} followers when one video hit ${views} views. Stop guessing. Steal what already works and make it yours.`;

/** Every word on the landing except prices (those: price-words.ts). A copy change is a change to this file only. */
export const WORDS = {
  brand: { line: BRAND_LINE },
  meta: {
    title: "Attila: the audience simulator for creators",
    description: "Attila turns your account into 1,000 simulated viewers in about two minutes. Play them your video, see who scrolls, when and why, and fix it first.",
  },
  header: { nav: NAV, signIn: "Sign in", home: "Attila home", navLabel: "Main" },
  // The page's one action says the price ("Try Attila for $1": priceWords().headerAction). Signed in, it opens the app.
  action: { open: "Open Attila" },
  /**
   * The hero (owner 2026-12-07, v2): the announcement pill, the dataset's live count and the word "steal" in the full
   * tone, the goal in the quiet grey, then a real post opened by TikTok's icon (VolumeReel's "Pingo AI" line) and its
   * creator's @, steal and make it yours, the action, then the strip of real posts under it (formats.tsx). Every figure and the
   * handle come from scale.ts, ledger-data.ts or cover-row-data.ts; these are the words around them.
   */
  hero: {
    // the pill over the headline: the twist nobody else has, one tap from the window that shows it (owner 2026-12-07,
    // words round 2, cut to one line on every phone). `viewers` is the test's size, scale.ts viewersPerTest.
    pill: { tag: "New", text: (viewers: string) => `Test your video on ${viewers} audience clones` },
    // the headline: the dataset's live count (count-up.tsx), then these words; `titleEnd` in the quiet grey.
    title: "viral videos you can steal",
    // the goal, as VolumeReel names its own ("to scale your app to $10K a month+"): a goal, not a promise
    titleEnd: "to get your next post to 1M\u00a0views.", // "1M views" never breaks across lines (owner 2026-12-07: "1M", shorter than "1 million")
    // the line under the headline, opened by the platform's icon: a real post from the ledger (its first row), named by
    // its creator's @ (owner 2026-12-07; ledger-data.ts handleOf), then "Stop guessing." and steal it and make it yours
    // (a period, not a colon: owner round 2). It ends there: the pill says the test. Not "simulated": she never used
    // Attila, so the line keeps the real fact (owner 2026-12-07). `line` is the whole line; `after` is what follows the
    // handle, which the hero sets apart.
    sub: {
      line: (handle: string, followers: string, views: string) => `${handle} ${subAfter(followers, views)}`,
      after: subAfter,
    },
    // the icon's name for a screen reader
    platform: "TikTok",
    // the second button, beside the action (wide only): the app's story under the hero (section 1, #steal)
    demo: "See how it works",
    // over the app's window: what it shows, and what the visitor does with it, before posting (owner 2026-12-08; the
    // dataset is the headline's)
    clone: {
      title: "Your audience, cloned.",
      line: "Test your video on them before you post.",
    },
    example: "Example account",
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
    title: "Formats that blew up",
    views: (n: string) => `${n} views`,
    note: (date: string) => `Public TikTok posts, counted ${date}. Their creators have no connection to Attila.`,
    see: (handle: string, views: string) => `${handle}’s post, ${views} views, on TikTok`,
  },
  // Section 1 (steal/steal.tsx): the app's own screens, from a viral video to her own hook, tested. The window's words
  // are the app's (steal-screens.tsx); these are the page's around it.
  steal: {
    title: "Steal what blew up.",
    titleEnd: "Make it yours. Test it first.",
    caption: "Example account and videos",
    label:
      "Attila on a phone, with an example account: Discover’s outliers, a video with 10 times its creator’s usual views, Remix this, then a new chat where the remix card gives her own hook. She tests the hook on her viewers: 64 of 100 would stop to watch.",
  },
  // Section 2 (viewers.tsx): the app's Audience page for the example account.
  viewers: {
    title: "Your 1,000 viewers.",
    titleEnd: "From your account.",
    caption: "Example account",
  },
  // Section: results (results.tsx). One card per creator; the entries are proof-data.ts's. The title says the days
  // when every card took the same number of them, and a span that is true of all of them when they differ.
  results: {
    title: "Same account.",
    titleEnd: (days: number | null) => (days === null ? "Weeks later." : `${days} days later.`),
    before: "Before",
    after: "After",
    see: "See the account",
    shot: (handle: string, when: string, date: string) => `${handle}’s profile ${when.toLowerCase()}, ${date}`,
    note: "Their own profiles and dashboards, unedited.",
    cards: "Results",
    card: (i: number, n: number) => `${i} of ${n}`,
  },
  // Section: their own videos (voices.tsx). Each plays in place on a tap, muted with captions; a second tap, sound.
  voices: {
    title: "They tested first.",
    titleEnd: "Then they posted.",
    play: (handle: string) => `Play ${handle}’s video`,
    sound: "Tap for sound",
    soundOn: "Sound on",
    see: "See the post",
    tap: "Tap to watch here, muted. Tap again for sound.",
  },
  // The founder (founder.tsx): the entry is proof-data.ts's.
  founder: {
    title: "I tested it on my own accounts first.",
    counted: (date: string) => `My own posts, counted ${date}.`,
  },
  offer: {
    // No "free setup" or "built before you pay" line anywhere (owner 2026-12-08: "just don't use the line at all"; it is
    // true only once funnel v2 is live).
    /** the way out, as every line of terms ends */
    cancel: "Cancel anytime",
    // The offer card (offer.tsx; owner page sketch round 2, Spotify's way of saying a trial): the dollar, its days and
    // what it holds, what follows in one sentence, what you get, then the plan rows and one button. The prices and
    // counts are pricing's (price-words.ts `card`).
    card: {
      forDays: (days: number) => `for ${days} days`,
      inside: (tests: string, credits: string) => `${tests} video tests · ${credits} credits`,
      then: (price: string, plan: string, trial: string) => `Then ${price} a month for ${plan}. Cancel before then and you’ve paid ${trial}, nothing more.`,
      audience: (viewers: string) => `Your ${viewers} audience clones`,
      tests: (n: string) => `${n} of your videos tested on them`,
      library: "viral videos to steal from",
      make: "Remixes, hooks and scripts",
      pick: (days: number) => `After ${days} days, the plan you pick`,
      /** a plan row's allowance: a count a month, or an unlimited plan's day */
      perMonth: (n: string) => `${n} videos tested a month`,
      unlimited: (perDay: string) => `Unlimited, up to ${perDay} a day`,
      per: "/mo",
      compare: "Compare every plan",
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
      /** The phone's switcher (price/plan-pick.tsx): its name for screen readers. */
      pick: "Plans",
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
    compare: {
      title: "Compare plans",
      /** the table is folded away under the cards: the line that opens it */
      open: "Compare every feature",
      /** The phone's switcher above the table (price/plan-pick.tsx): its name for screen readers. */
      pick: "Plan shown in the table",
      /** The label column's header, for screen readers only (prototype d10/bottom). */
      what: "What you get",
      /** What a ✓ and a — say to a screen reader. */
      included: "Included",
      notIncluded: "Not included",
      perYear: "a year",
      money: {
        title: "Credits and billing",
        credits: "Credits each month",
        /** a plan with no monthly count: unlimited, and what it may spend in a day */
        unlimited: (perDay: string) => `Unlimited, up to ${perDay} a day`,
        tests: "Videos tested each month",
        upTo: (n: string) => `Up to ${n}`,
        upToADay: (n: string) => `Up to ${n} a day`,
        starts: "How it starts",
        trial: (days: number, price: string, credits: string) => `${days} days for ${price}, ${credits} credits`,
        noTrial: "No trial",
        billing: "Billing",
        monthly: "Monthly, cancel anytime",
        yearly: (price: string) => `${price} once a year`,
      },
      test: {
        title: "Test before you post",
        rows: [
          "Your video played to 1,000 viewers built from your account",
          "The second they scroll, and who leaves",
          "What holds attention, second by second",
          "Who your viewers are, in their own words",
        ],
      },
      make: {
        title: "Make the next one",
        rows: [
          "What’s blowing up in your niche",
          "Any viral video, made yours as a script",
          "Hooks tested on your audience",
          "Your strategist, 24/7",
        ],
      },
      // `seats` shows only while price-words.ts TEAM_SEATS_LIVE is true; support by plan id, as pricing names it
      account: {
        title: "Account",
        seats: "Seats",
        support: "Support",
        supportLevel: { starter: "Standard", pro: "Priority", studio: "Dedicated" },
      },
      buy: {
        title: "What credits buy, on every plan",
        score: "A video tested",
        remix: "A remix of a viral video",
        script: "A script",
        hooks: "A hooks pack",
        chat: "Chat with your strategist",
        chatCost: "Included, no credits",
        cost: (n: number) => (n === 1 ? `${n} credit` : `${n} credits`),
      },
    },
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
