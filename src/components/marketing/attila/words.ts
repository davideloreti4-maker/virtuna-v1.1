// src/components/marketing/attila/words.ts
/** Every word on the landing except prices (those: price-words.ts). A copy change is a change to this file only. */
export const WORDS = {
  meta: {
    title: "Attila: know how your audience reacts before you post",
    description: "Attila plays your video to 1,000 viewers built from your account. See who watches, who scrolls, and why. Fix it. Then post the one that hits.",
  },
  header: { nav: [{ label: "Platform", href: "#platform" }, { label: "Pricing", href: "#price" }, { label: "Questions", href: "#questions" }], signIn: "Sign in", home: "Attila home", navLabel: "Main" },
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
    everything: "Everything in Attila",
    items: [
      { title: "Your audience, before you post", line: "1,000 viewers built from your account watch your video first." },
      { title: "The second they scroll, and the fix", line: "Who leaves, when, and exactly what to change." },
      { title: "What’s blowing up in your niche", line: "The viral videos in your space, and why they worked." },
      { title: "Any viral video, made yours", line: "Turned into your script, shot by shot." },
      { title: "Hooks that stop the scroll", line: "Five openings for every idea, tested on your audience." },
      { title: "Your strategist, 24/7", line: "Ask anything about your account, your audience or your next video." },
    ],
    startHere: "Start here",
    costTitle: "What creators pay for this today",
    cost: [
      { what: "A content strategist", price: "$150–300 an hour" },
      { what: "A scriptwriter", price: "$50–200 a script" },
      { what: "An account audit", price: "$50–250" },
      { what: "Your audience’s reaction before you post", price: "Never possible. Until now." },
    ],
    costLastName: "Attila",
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
  // Only pages the app has (words.test.ts checks). On 2026-12-04 there is no /privacy, /terms or imprint
  // page; add { label: "Privacy", href: "/privacy" } etc. in the pull request that adds the page.
  footer: { company: "Attila Labs", links: [] as readonly { label: string; href: string }[] },
} as const;
