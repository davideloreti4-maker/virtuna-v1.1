// src/components/marketing/attila/words.ts
/** The page's three anchors: the header's and the footer's. */
const NAV = [{ label: "Platform", href: "#platform" }, { label: "Pricing", href: "#price" }, { label: "Questions", href: "#questions" }] as const;

/** Every word on the landing except prices (those: price-words.ts). A copy change is a change to this file only. */
export const WORDS = {
  meta: {
    title: "Attila: know how your audience reacts before you post",
    description: "Attila plays your video to 1,000 viewers built from your account. See who watches, who scrolls, and why. Fix it. Then post the one that hits.",
  },
  header: { nav: NAV, signIn: "Sign in", home: "Attila home", navLabel: "Main" },
  action: { start: "Simulate my audience", open: "Open Attila" },
  hero: {
    title: "Know how your audience reacts before you post.",
    sub: "Attila plays your video to 1,000 viewers built from your account. See who watches, who scrolls, and why. Fix it. Then post the one that hits.",
    example: "Example account",
  },
  trust: { reads: "Reads", platforms: ["TikTok", "Instagram"], builtOn: "Built on", models: ["Qwen", "Gemini", "DeepSeek"] },
  why: {
    title: "Everyone else finds out after they post.",
    body: "You post, wait two days, and the numbers tell you it flopped. The creators who made it learned what their audience wants the slow way: years of that. Attila shows you before you post.",
    // the band's two cards (band.tsx): each row's steps, the last one its verdict
    rows: [
      { label: "Everyone else", steps: ["Post", "Wait two days", "It flopped."] },
      { label: "With Attila", steps: ["Show it to your 1,000", "Fix the first 3 seconds", "Post the one that hits."] },
    ],
    // inside the cards: the posted pill and the views line's ends, the left card's clock (and its name for screen
    // readers), Attila's chip once it is done, and the line under the best opening
    posted: "Posted",
    views: "Views",
    done: "Done",
    hours: (h: number) => `${h} h`,
    hoursLabel: "Hours since posting",
    testedAgain: (n: number) => `Tested again: ${n} of every 100 would stop to watch.`,
  },
  platform: {
    title: "Everything you need to make it. In one app.",
    chapters: [
      { id: "audience", title: "Your audience.", line: "1,000 viewers built from your account: who they are, what they stay for, what makes them scroll." },
      { id: "scroll", title: "The second they scroll.", line: "Watch them react as your video plays. See who leaves, when, and what to change." },
      { id: "brain", title: "What holds attention.", line: "Four signals, second by second.", caption: "A model of attention, not a scan." },
      { id: "discover", title: "What’s blowing up in your niche.", line: "Viral videos in your space, and why they worked." },
      { id: "remix", title: "Make it yours.", line: "Any viral video turned into your script, with five hooks tested on your audience." },
      { id: "strategist", title: "Your strategist, 24/7.", line: "“Why did they scroll at 0:03?” Ask, and get the fix." },
    ],
  },
  proof: { title: "Creators who see it first." },
  offer: {
    costTitle: "What creators pay for this today",
    cost: [
      { what: "A content strategist", price: "$150–300 an hour" },
      { what: "A scriptwriter", price: "$50–200 a script" },
      { what: "An account audit", price: "$50–250" },
      { what: "Your audience’s reaction before you post", price: "Never possible. Until now." },
    ],
    costLastName: "Attila",
    // The app's own labels on the pieces beside the costs (price/cost.tsx). What is inside them is the live panels':
    // the strategist's question and answer, the script's lines, the group's sheet and the moment, from sample.ts.
    costPieces: {
      script: "Script",
      scrollsWhen: "Scrolls when",
      inLast: (name: string) => `In ${name}’s last video`,
    },
    // The three app pieces under the plan cards (price/pieces.tsx): each piece's caption, then the app's own words
    // inside them (the result's ring, the hooks card, the ask for proven videos and their "10× usual").
    pieces: {
      captions: ["Your audience, before you post", "Hooks that stop the scroll", "What’s blowing up in your niche"],
      open: "Open simulation",
      watchToEnd: "watch to the end",
      wouldStop: "Would stop to watch",
      per100: "of every 100 viewers",
      ask: "Find proven meal prep videos",
      usual: "usual",
    },
    // The plan cards (price-words.ts builds them). Plan names, prices, credit counts and savings come from pricing:
    // the functions take them as they are shown ("1,500", "$189", "Creator").
    plans: {
      /** The phone's switcher (price/plan-pick.tsx): its name for screen readers. */
      pick: "Plans",
      per: "a month",
      billedMonthly: "Billed monthly",
      includedTitle: "What’s included",
      plusTitle: (plan: string) => `Everything in ${plan}, plus:`,
      creditsLine: (credits: string, simulations: string) => `${credits} credits a month, about ${simulations} full simulations`,
      // the cheapest card's list after its credits line: what every plan includes (owner ruling 2026-12-04)
      everyPlan: [
        "Your video played to 1,000 viewers built from your account",
        "The second they scroll, and who leaves",
        "Hooks, scripts and remixes, tested on your audience",
        "Your strategist, 24/7",
      ],
      moreCredits: (times: number, credits: string, simulations: string) =>
        `${times}× the credits: ${credits} a month, about ${simulations} full simulations`,
      prioritySupport: "Priority support",
      yearly: {
        name: "Yearly",
        saving: (amount: string) => `Save ${amount}`,
        tagline: (plan: string) => `The ${plan} plan, paid once a year.`,
        billedToday: (price: string) => `${price} billed today`,
        action: "Get the year",
        less: (amount: string, plan: string) => `${amount} less than twelve months of ${plan}`,
        refill: (credits: string) => `Your ${credits} credits refill every month`,
        noTrial: "No trial: the year starts today",
      },
    },
    // The compare table (price-words.ts fills in the numbers).
    compare: {
      title: "Compare plans",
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
        simulations: "Full simulations each month",
        about: (n: string) => `About ${n}`,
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
      account: { title: "Account", seats: "Seats", support: "Priority support" },
      buy: {
        title: "What credits buy, on every plan",
        score: "A full simulation",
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
    items: [
      { q: "I don’t have anything filmed.", a: "Start from a viral video in your niche. Attila turns it into your script and tells you what to film." },
      { q: "My account is small or new.", a: "No posts yet? Describe your viewers in a sentence, and Attila builds them from that." },
      { q: "My niche is different.", a: "Your audience is built from your account, and the viral videos come from your niche." },
      { q: "How does it know how my audience reacts?", a: "It builds 1,000 viewers from your account and your niche, then plays your video to them second by second. It’s a simulation, and we show you what really happened after you post." },
      // the fifth question names the trial length, so it and its answer are price words:
      // priceWords().afterTrialQuestion and priceWords().afterTrialAnswer.
    ],
  },
  close: { title: "Your next video could be the one.", line: "Know how your audience reacts before you post." },
  // the pause control's label while the page plays / while it is paused (pause-control.tsx)
  pause: { pause: "Pause animation", play: "Play animation" },
  // The footer: the header's anchors, then Sign in (the header's words and href), a hairline, the © line.
  // `links` are legal pages, only pages the app has (words.test.ts checks). On 2026-12-04 there is no /privacy, /terms
  // or imprint page; add { label: "Privacy", href: "/privacy" } etc. in the pull request that adds the page.
  footer: {
    company: "Attila Labs",
    copyright: "© 2026 Attila Labs",
    nav: NAV,
    navLabel: "Footer",
    links: [] as readonly { label: string; href: string }[],
  },
} as const;
