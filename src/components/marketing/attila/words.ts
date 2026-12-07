// src/components/marketing/attila/words.ts
/** The page's three anchors: the header's and the footer's. */
const NAV = [{ label: "Platform", href: "#platform" }, { label: "Pricing", href: "#price" }, { label: "Questions", href: "#questions" }] as const;

/**
 * What Attila is, in one line: the category it names, not a rank in one ("#1", "best" and "first" are claims the page
 * cannot back and ad policy rejects). Above the headline, in the page's title and beside the footer's lockup.
 */
const BRAND_LINE = "The audience simulator for creators";

/** Every word on the landing except prices (those: price-words.ts). A copy change is a change to this file only. */
export const WORDS = {
  brand: { line: BRAND_LINE },
  meta: {
    title: "Attila: the audience simulator for creators",
    description: "Attila turns your account into 1,000 simulated viewers in about two minutes. Play them your video, see who scrolls, when and why, and fix it first.",
  },
  header: { nav: NAV, signIn: "Sign in", home: "Attila home", navLabel: "Main" },
  // The page's one action says the price ("Start for $1": priceWords().headerAction). Signed in, it opens the app.
  action: { open: "Open Attila" },
  hero: {
    // the headline in two tones: the claim, then when (hero.tsx draws `titleEnd` in the quiet grey)
    title: "See the exact second viewers scroll away.",
    titleEnd: "Before you post.",
    sub: "Attila turns your account into 1,000 simulated viewers in about two minutes. Play them your video, see who scrolls, when and why, and fix it first.",
    // the first line of the page, over the headline: the dataset's count from scale.ts, counting up once (count-up.tsx)
    stat: { dataset: "videos analyzed" },
    example: "Example account",
  },
  // The handle field beside the action (handle-start.tsx). It is optional: an empty field starts the same setup.
  // The audience is built from a TikTok account today, so the field says TikTok where a visitor can see it.
  handle: { label: "Your TikTok handle", placeholder: "yourtiktok", at: "@" },
  // The logo wall (band.tsx): the small word over each cell's name. Which cells there are, and which are live, is
  // logos.ts's (a model is on the page only while the code calls it).
  wall: { platform: "Made for", model: "Built on", next: "Coming soon", company: "A product of", soon: "Coming soon to" },
  // The numbers strip (band.tsx): the figures are scale.ts's, these are their names and the line that dates them.
  why: {
    title: "Everyone else finds out after they post.",
    body: "You post, wait two days, and the numbers tell you it flopped. By then it’s public, and it’s too late to fix. Attila shows you while you can still change it.",
    // the band's two cards (band.tsx): each row's steps, the last one its verdict
    rows: [
      { label: "Everyone else", steps: ["Post", "Wait two days", "It flopped."] },
      { label: "With Attila", steps: ["Test it on your 1,000 viewers", "Fix the first 3 seconds", "Post the one that hits."] },
    ],
    // inside the cards: the posted pill and the views line's ends, the left card's clock (and its name for screen
    // readers), Attila's chip once it is done. What stands under the new opening is the app's own label, drawn by the
    // app's part (platform/panels/chat.tsx): the page writes no sentence of its own there.
    posted: "Posted",
    views: "Views",
    done: "Done",
    hours: (h: number) => `${h} h`,
    hoursLabel: "Hours since posting",
  },
  platform: {
    // in two tones: the test the visitor came for, then what it leads to
    title: "Test the video.",
    titleEnd: "Then make the next one.",
    // The tour opens with the test (the result, who the viewers are, what holds their attention, asking why), then
    // the next video (find one that worked, make it yours). Each line says only what its panel shows, and the panel
    // shows only what the app has (owner 2026-12-06): the result names who leaves and when; hooks get their numbers
    // when the creator simulates them; a video's page is where the app says why it worked.
    chapters: [
      { id: "scroll", title: "The second they scroll.", line: "Your video plays to your 1,000 viewers. You see which groups leave, and at which second." },
      { id: "audience", title: "Your audience.", line: "1,000 simulated viewers in ten groups, built from your account. Open a group to see how it judges a video." },
      { id: "brain", title: "What holds attention.", line: "Where eyes go, how closely they follow, how much it moves them, when minds wander. Second by second." },
      { id: "strategist", title: "Ask why they left.", line: "“Why did they scroll at 0:03?” Attila answers from your results and tells you what to change." },
      { id: "discover", title: "What’s blowing up in your niche.", line: "Videos that beat their creator’s usual views. Open one to see why it worked." },
      { id: "remix", title: "Make it yours.", line: "Pick one. Attila turns it into your own hook and script. Then test 5 hooks on your audience." },
    ],
    /** the app's own caption under its Brain panel (result/brain-panel.tsx): inside the brain panel's frame, and under
        it on a phone (panels/brain.tsx), before the surface's credit */
    brainCaption: "A model of attention, not a scan.",
  },
  // The small label over a section's title (landing.module.css .label).
  labels: { platform: "The platform", library: "The library", method: "How it works", offer: "Pricing" },
  // The ledger (ledger.tsx): real posts from the library. Its title is the first row's own numbers (ledger-data.ts).
  ledger: {
    title: (followers: string, views: string) => `${followers} followers. ${views} views.`,
    line: "Real TikTok posts from the library, ranked by views per follower. Open one in Attila to see why it worked and turn it into your script.",
    /** the library's size, said once, here (scale.ts counts it; the hero's first line is the whole dataset) */
    library: (videos: string, views: string) => `From a library of ${videos} viral videos with ${views} views between them.`,
    cols: { hook: "Hook", followers: "Followers", views: "Views", times: "vs. followers" },
    times: (n: string) => `${n}×`,
    see: "See the post",
    seeLabel: (hook: string) => `See the post that opens “${hook}”`,
    note: (date: string) => `Public TikTok posts, counted ${date}. Their creators have no connection to Attila.`,
  },
  // How it works, said plainly (method.tsx): what the simulation is built from, and what it does not promise.
  method: {
    // in two tones, as the headline: the statement, then what follows from it
    title: "It’s a simulation.",
    titleEnd: "Here’s what that means.",
    items: [
      { title: "Built from your account", line: "Attila reads your public TikTok videos and builds ten viewer groups from them: who they are, what they stay for, what makes them scroll." },
      { title: "Ten groups, 1,000 viewers", line: "Each group gets its share of your audience. If 16% of your viewers are loyal followers, that group is 160 of the 1,000." },
      { title: "The whole video, second by second", line: "Attila watches your video, picture and sound. Each group decides at every second whether it stays." },
      { title: "What it can’t do", line: "It can’t promise views. Nothing can. It shows where your viewers would leave, while you can still change the video." },
    ],
  },
  // Creators' results (proof.tsx). The entries are proof-data.ts's; `slot` is what an open slot says it is waiting for
  // (a preview build only: visitors never see a slot).
  proof: {
    label: "Results",
    title: "They tested first.",
    titleEnd: "Then they posted.",
    see: "See the account",
    slot: {
      tag: "Placeholder",
      name: "Creator name",
      handle: "@handle",
      followers: "000K followers",
      platform: "TikTok or Instagram",
      before: "000",
      after: "0.0M",
      measure: "views a video",
      span: "in how long",
      quote: "One sentence from the creator, in their own words.",
    },
  },
  // The founder (proof.tsx): the entry is proof-data.ts's; `slot` says what goes where.
  founder: {
    label: "Who built it",
    slot: {
      name: "Founder name",
      role: "Founder, Attila",
      lines: [
        "One line in your own voice: what you built before this.",
        "Two or three sentences: the accounts you grew, what they earned, and why you built Attila for other creators.",
      ],
      stats: [
        { figure: "0.0M", label: "followers on own accounts" },
        { figure: "000M", label: "views on own videos" },
        { figure: "0", label: "businesses built on it" },
      ],
    },
  },
  // How many creators use it, over the rating (proof.tsx): the count is proof-data.ts's.
  crowd: { line: (n: string) => `Used by ${n} creators`, slot: "Used by 000 creators" },
  // Receipts (proof.tsx): creators' own screenshots, each under the result it shows.
  receipts: {
    label: "Receipts",
    title: "Their screenshots.",
    titleEnd: "Their own analytics, unedited.",
    see: "See the post",
    slot: { label: "000K views", alt: "A creator’s own screenshot goes here: their analytics, unedited." },
  },
  // The rating under the hero's action (proof.tsx): only with a source a visitor can open.
  rating: {
    stars: "5 stars",
    line: (score: string, n: string, source: string) => `${score} from ${n} reviews on ${source}`,
    slot: "0.0 from 000 reviews on a source visitors can open",
  },
  offer: {
    /**
     * The free part, said first under the hero's and the close's action: a visitor's first money fact is "free".
     * No price, trial length or credit count in it (price-words.ts adds the paid sentence after it).
     */
    setup: "Free setup: 3 questions, about 2 minutes, no card.",
    // What the dollar buys, above the plan cards (price.tsx): the trial's own contents, each line with its note. The
    // counts in it are pricing's and scale.ts's (price-words.ts fills them in); a line with no count is said here whole.
    stack: {
      title: (price: string) => `What ${price} gets you`,
      audience: (viewers: string) => `Your ${viewers} simulated viewers, built from your account`,
      audienceNote: "Free. Look at your viewers before you pay anything.",
      tests: (n: string) => `${n} of your videos tested on them`,
      testsNote: "Who leaves, at which second, and why",
      library: (videos: string) => `The library: ${videos} viral videos`,
      libraryNote: (views: string) => `${views} views between them`,
      make: "Scripts, hooks and remixes",
      makeNote: (credits: string) => `Paid from the same ${credits} credits`,
      strategist: "Strategist chat",
      strategistNote: "Doesn’t use credits",
    },
    /** the way out, as every line of terms ends */
    cancel: "Cancel anytime",
    // What the same help costs elsewhere. The last fact has no price of its own: the column's end says Attila's
    // (`priceWords().costLast`, the trial offer).
    costTitle: "What the same help costs",
    cost: [
      { what: "A content strategist", price: "$150–300 an hour" },
      { what: "A scriptwriter", price: "$50–200 a script" },
      { what: "An account audit", price: "$50–250" },
      { what: "Your audience’s reaction before you post", price: null },
    ],
    costLastName: "Attila",
    // The pieces beside the costs (price/cost.tsx) and the three under the plan cards (price/pieces.tsx) are the app's
    // own parts, drawn with the app's own labels (platform/panels/chat.tsx and its neighbours; a test holds each label
    // to the app's). The page's words here are only the three captions.
    pieces: {
      captions: ["Your audience, before you post", "Hooks tested on your viewers", "What’s blowing up in your niche"],
    },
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
    // The objections a creator arrives with, in the order they come up, answered plainly (questions.tsx puts the
    // price's question, which is pricing's, after `first`, then the small-account one, whose numbers are the ledger's).
    first: [
      { q: "What happens when I tap Start?", a: "Three quick questions and your email. Attila builds your 1,000 viewers for free, in about two minutes. You pay when you test your first video." },
      { q: "Can an AI really tell how my video will do?", a: "It can’t tell you how many views you’ll get. Nobody can. It shows the seconds where viewers like yours are likely to scroll, and why, so you can fix them before you post. Want to check it? Test a video you’ve already posted and compare it with your own analytics." },
    ],
    small: {
      q: "My account is small or new.",
      a: (followers: string, views: string) => `Small is fine: Attila builds from whatever you’ve posted. No posts yet? It builds an audience for your niche instead. And small accounts do break out: one post in the library got ${views} views from an account with ${followers} followers.`,
    },
    items: [
      { q: "Does it work for Instagram?", a: "Yes. The library and the tests work for Reels too. Your simulated viewers are built from a TikTok account today. No TikTok? Tell Attila what your videos are about and it builds an audience for your niche." },
      { q: "What does it need from my account?", a: "Your handle. Attila reads your public videos and their numbers. It never asks for your password." },
      { q: "Why not just ask ChatGPT?", a: "A chatbot hasn’t watched your video and doesn’t know your viewers. Attila watches the whole video, picture and sound, and plays it to an audience built from your account." },
      { q: "I don’t have anything filmed.", a: "Start from a viral video in your niche. Attila turns it into your script and tells you what to film." },
      { q: "Will I sound like everyone else?", a: "A remix keeps the structure that worked and swaps in your subject and your words. The script is written for your audience, then tested on it." },
    ],
  },
  // the close removes the last objection: what is free, how long it takes, what the first test costs (the price is pricing's)
  close: {
    title: "Don’t find out after you post.",
    line: (price: string) => `Your 1,000 viewers are free and ready in about two minutes. Your first test is ${price}.`,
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
