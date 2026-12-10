/**
 * first-run-words.ts — every string of funnel v3's first run (spec docs/superpowers/specs/2026-12-10-funnel-v3-first-
 * run-design.md), word for word where the spec gives them. Lines the spec does not give are marked "not in the spec"
 * (plan, "Spec deviations" 7). "Test" for actions and objects; "simulated" only as a describing word.
 */
export const FIRST_RUN_WORDS = {
  goal: { grow: "More views", sell: "More sales" },
  status: {
    startingTrial: "Starting your trial…",
    building: "Building your audience",
    read: (n: number) => `Building your audience · ${n.toLocaleString("en-US")} ${n === 1 ? "video" : "videos"} read`,
    fromNiche: "Building your audience from your niche",
    stillBuilding: "Still building…",
    ready: "Your 1,000 simulated viewers are ready",
    /** Not in the spec: a buyer without an account, before their niche. */
    nicheFirst: "Add your niche to build your audience",
    thin: (handle: string) => `We couldn't read @${handle}. It may be private or have no posts yet.`,
    /** Not in the spec: a niche that found too few videos. */
    nicheThin: "Attila couldn't find enough videos for that niche. Try other words.",
    failed: "That's on our side. Try again.",
  },
  problem: {
    otherHandle: "Use a different @",
    describe: "Describe your niche instead",
    tryAgain: "Try again",
  },
  card: {
    title: (goal: string) => `Your first Test · ${goal}`,
    latestPost: "Your latest post",
    firstVideo: "Your first video",
    waits: "Runs when your audience is ready",
    playing: "Playing it to your simulated audience",
    addOne: "Add one to test it on them",
    open: "Open",
    said: "Attila said",
    watchEnd: "watch to the end",
    got: "It got",
    /** "It got 604 views": the word after the number; "so far" while the post is under three days old. */
    views: (n: number, soFar: boolean) => `${n === 1 ? "view" : "views"}${soFar ? " so far" : ""}`,
    // TestingCard's words (FUNNEL_WORDS.testing / .upload), as the spec says.
    failed: "The Test didn't finish.",
    tryAgain: "Try again",
    untestable: "We couldn't test your latest post. Upload a video instead.",
    noLatest: "We couldn't find your latest post. Upload it here instead.",
    choose: "Choose a video",
  },
  upload: {
    title: "Test a video you haven't posted",
    afterLatest: "Runs after your latest post",
    ready: "Play it to your 1,000 simulated viewers",
    waits: "Runs when your audience is ready",
    playing: "Playing it to your simulated audience",
    /** Today's upload words (FUNNEL_WORDS.upload.failed). */
    failed: "The upload didn't finish. Try again.",
  },
  niche: {
    title: "What's your niche?",
    /** Not in the spec: the field's label. */
    label: "Your niche",
    placeholder: "e.g. busy parents who meal-prep",
    submit: "Build my audience",
    account: "Add your account instead",
  },
  toast: {
    trial: "Trial started · $1 paid",
    ready: "Your simulated audience is ready",
    view: "View",
    result: "Your first result is in",
    held: "Runs when your audience is ready",
    /** Not in the spec: a held video's Test finished (its result is in a chat of its own), and its Library action. */
    heldDone: "Your video's result is in",
    library: "Library",
  },
  sheet: {
    building: "Building your audience",
    /** Not in the spec: the sheet's title once the audience is ready (the ready mail's subject). */
    ready: "Your audience is ready",
    viewers: "1,000",
    viewersWord: "simulated viewers",
    /** The spec's background line is these two sentences; the second only for a buyer with an address to mail. */
    background: "It keeps building in the background, even if you close Attila.",
    mailWhenReady: "We'll email you when it's ready.",
    playing: "Your latest post is playing to them now.",
    /** Not in the spec: a buyer without an account, audience ready, no video yet. */
    readyNoAccount: "Add your first video on Home to play it to them.",
    resultIn: "Your first result is in. It's on Home.",
    lookAround: "Look around",
    done: "Done",
    seeResult: "See your first result",
  },
  confirm: {
    line: "Confirm your email to keep your account",
    action: "Enter code",
    /** Not in the spec: the code sheet's title and its dismiss (the spec says only "dismissable"). */
    title: "Confirm your email",
    dismiss: "Not now",
    taken: "This email has an account. Sign in to move your trial there.",
    /** Not in the spec's words (the spec says it must be said before they choose). */
    takenNote: "Only your trial moves. Your audience and your first result stay here.",
    /** Not in the spec: Settings for a buyer who has not confirmed yet, the trial's cancel row (plan, spec deviation 4). */
    settings: {
      trialTitle: "Your trial",
      trialLine: (email: string) => `Cancel anytime on Whop: sign in there with ${email}.`,
      manage: "Manage on Whop",
    },
  },
  sidebar: { building: "Building" },
  mail: {
    subject: "Your audience is ready",
    /** Not in the spec: the inbox preview line. */
    preheader: "1,000 simulated viewers, ready for your first Test.",
    title: "Your audience is ready",
    /** No handle (a described build): part 1's sentence for it (`V3_WORDS.locked.readyLine`). */
    built: (handle: string | null) =>
      handle ? `1,000 simulated viewers, built from @${handle}'s videos.` : "1,000 simulated viewers, built from your niche.",
    latest: "Open Attila to see what it says about your latest post.",
    button: "See your audience",
    otherDevice: "On another device? Use the button in our 'Confirm your email' message to sign in there.",
  },
} as const;
