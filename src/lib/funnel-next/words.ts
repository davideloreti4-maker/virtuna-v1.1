/**
 * Every word the funnel's cards say (spec §1). No digit may appear here (words.test.ts): counts, prices and
 * the teaser sentence are built from data by functions in teaser-words.ts.
 */
export const FUNNEL_WORDS = {
  dialogTitle: "Set up Attila",
  platform: { title: "Where do you post?", tiktok: "TikTok", instagram: "Instagram", alreadyPaid: "Already paid? Sign in" },
  niche: { title: "Your niche", hint: "We'll show you what's working in it." },
  feed: { title: "Your feed is ready", next: "Next" },
  teaser: {
    title: "Your niche's top video, played to its audience",
    paymentFailed: "The payment didn't go through. Nothing was charged.",
  },
  account: {
    title: "Save your account",
    lead: "Your trial is on. Save it to this email so you never lose it.",
    restoreLead: "Sign in with the email you paid with. Your trial moves to that account.",
    email: "Email",
    send: "Send code",
    code: "The code from your email",
    save: "Save",
    resend: "Send again",
    otherEmail: "Use a different email",
    google: "Continue with Google",
    taken: "This email already has an account. We sent a code to sign in, and your trial moves there.",
    targetHasPlan: "That account already has a plan, so your new trial stays on this one.",
    failed: "That didn't work. Check the code and try again.",
  },
  handle: {
    title: "Your handle",
    tiktok: "Your TikTok handle",
    instagram: "Your Instagram handle",
    go: "Build my audience",
    unlocking: "Unlocking your trial…",
    stillBuilding: "Still building your audience. This takes about two minutes.",
    invalid: "That doesn't look like a handle. Type it as it shows on your profile.",
    stillUnlocking: "Payment received. Your trial is still on its way; this page keeps checking.",
    unreadable: "We couldn't read that account. It may be private, or have no posts yet.",
    fallbackLead: "You can still test today, on an audience built for your niche:",
    upload: "Upload your latest video",
    topVideo: "Test my niche's top video instead",
  },
  result: { title: "Testing your latest post", running: "Playing it to your audience…", failed: "The Test didn't finish.", retry: "Try again" },
} as const;
