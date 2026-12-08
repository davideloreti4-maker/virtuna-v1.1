/**
 * Every word the funnel says (spec 2026-12-07 handle-first, §1 and §3). No digit and no spelled-out number may
 * appear here (words.test.ts): counts come from data, the price from TRIAL (actions.ts). Functions take a bare
 * handle (no "@").
 */
export const FUNNEL_WORDS = {
  dialogTitle: "Set up Attila",
  audienceOf: (handle: string, isOwn: boolean) => (isOwn ? "your audience" : `@${handle}'s audience`),
  field: {
    label: "Your handle",
    at: "@",
    placeholder: "yourhandle",
    /** the field's button (owner 2026-12-08: short, "Try for $1"): the price is TRIAL's. No "Sign in" under it any
     *  more (owner 2026-12-08): the landing's header carries the way back in. */
    go: (price: string) => `Try for ${price}`,
    invalid: "That doesn't look like a handle. Type it as it shows on your profile.",
    noSession: "Attila couldn't start just now. Try again in a moment.",
  },
  /** Card 1, when the landing's field could not tell (a bare @; a pasted profile link names its site). */
  platform: {
    title: (handle: string) => `Is @${handle} on TikTok or Instagram?`,
    tiktok: "TikTok",
    instagram: "Instagram",
  },
  isItYou: {
    title: (handle: string) => `Is @${handle} you?`,
    yes: "Yes, it's me",
    no: "No, a creator I look up to",
  },
  lens: { title: "What do you want from your next post?", views: "More views", sales: "More sales" },
  building: {
    title: (handle: string, isOwn: boolean) => (isOwn ? "Building your audience" : `Building @${handle}'s audience`),
    followers: "followers",
    reading: (handle: string) => `Reading @${handle}…`,
    /** The build's three steps as the card says them (the server names them for an own account,
     *  `calibration-stages.ts`); on the creator path they are theirs. */
    steps: {
      scraping: (isOwn: boolean) => (isOwn ? "Reading your followers" : "Reading their followers"),
      watching: (isOwn: boolean) => (isOwn ? "Watching your videos" : "Watching their videos"),
      synthesizing: (isOwn: boolean) => (isOwn ? "Building your audience profile" : "Building their audience profile"),
    },
  },
  unreadable: {
    lead: (handle: string) => `We couldn't read @${handle}. It may be private, or have no posts yet.`,
    offer: "No posts yet? Use a creator you'd like to grow like",
    field: {
      label: "A creator's handle",
      placeholder: "creatorhandle",
      invalid: "That doesn't look like a handle. Type it as it shows on their profile.",
    },
    go: "Build their audience",
  },
  buildFailed: { lead: "The build stopped before it finished.", retry: "Try again", otherHandle: "Use a different handle" },
  reveal: { paymentFailed: "The payment didn't go through. Nothing was charged." },
  unlocking: {
    title: "Unlocking your trial…",
    still: "Payment received. Your trial is still on its way; this page keeps checking.",
  },
  account: {
    title: "Save your account",
    lead: "Your trial is on. Save it to this email so you never lose it.",
    email: "Email",
    send: "Send code",
    code: "The code from your email",
    save: "Save",
    resend: "Send again",
    otherEmail: "Use a different email",
    google: "Continue with Google",
    failed: "That didn't work. Check the code and try again.",
    unavailable: "Saving is unavailable right now.",
    sendFailed: "That didn't send. Try again in a moment.",
    googleFailed: "Google didn't connect. Use your email instead.",
    savedStale: "Your account is saved. This page hasn't caught up yet.",
    continue: "Continue",
    taken: "This email already has an account. Use a different email.",
    restoreTitle: "Sign in to your account",
    restoreLead: "Sign in with the email you paid with. Your trial moves to that account.",
    restoreNone: "We found no trial paid with this account's email.",
    open: "Open Attila",
    restoreTaken: "This email already has an account. We sent a code to sign in, and your trial moves there.",
    verifyEmail: "Sign in with an email code to restore",
    targetHasPlan: "That account already has a plan, so your new trial stays where it is.",
  },
  upload: {
    title: "Upload your video",
    missingLatest: "We couldn't find your latest post. Upload it here instead.",
    latestUntestable: "We couldn't test your latest post. Upload a video instead.",
    creatorLead: (handle: string) => `Upload a video to test it on @${handle}'s audience.`,
    pick: "Choose a video",
    uploading: "Uploading…",
    failed: "The upload didn't finish. Try again.",
    /** `limit`: the upload limit as data shows it ("200 MB", from `VIDEO_MAX_BYTES`): no number is typed here. */
    tooBig: (limit: string) => `That video is over ${limit}. Choose a smaller one.`,
  },
  testing: {
    title: (isOwn: boolean) => (isOwn ? "Testing your latest post" : "Testing your video"),
    running: "Playing it to the audience…",
    failed: "The Test didn't finish.",
    retry: "Try again",
    upload: "Upload a video instead",
  },
} as const;
