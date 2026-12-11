import { TRIAL, type Plan } from "@/lib/pricing";
import { count, SCALE } from "@/components/marketing/attila/scale";

/** Every word of part 1's screens (spec 2026-12-10, v6 prototype). */
export const V3_WORDS = {
  header: { back: "Back", label: "2 quick questions" },
  goal: {
    title: "What do you want from your next post?",
    line: "Attila sets up your first Test around it.",
    grow: { title: "More views", line: "Reach more people with every post." },
    sell: { title: "More sales", line: "Turn viewers into buyers." },
  },
  account: {
    title: "What's your account?",
    line: "Attila reads your public videos and builds 1,000 simulated viewers who watch like your audience.",
    tiktok: "TikTok",
    instagram: "Instagram",
    fieldLabel: "Your @",
    placeholder: "yourhandle",
    continue: "Continue",
    noAccount: "I don't have an account yet",
    invalid: "That doesn't look like a handle. Type it as it shows on your profile.",
  },
  locked: {
    title: "Your audience is ready to build",
    readyLine: (noAccount: boolean) => `1,000 simulated viewers, built from your ${noAccount ? "niche" : "videos"}.`,
    ringLabel: "1,000 viewers",
    setUp: "Set up for you",
    accountTitle: (handle: string | null) => (handle ? `@${handle}` : "Your niche"),
    accountLine: (platform: string | null) => (platform ? `Your account · ${platform}` : "Add it after you unlock"),
    goalLine: "Your goal",
    firstTitle: (named: boolean) => (named ? "Your latest post" : "Your first video"),
    firstLine: (named: boolean) => (named ? "First Test: see your result" : "First Test: add one after you unlock"),
    builtOn: `Built on ${count(SCALE.dataset)} analyzed videos`,
    button: "Build my audience",
    preparing: "Getting your trial ready",
    failed: "Something went wrong on our side. Try again.",
    paymentFailed: "The payment didn't go through. Nothing was charged.",
    example: {
      label: "What a Test shows you",
      tag: "Example",
      desktopLine: "One video, played to 1,000 simulated viewers",
      at: "0:03",
      title: "A third have left by 0:03",
      line: "No food on screen yet, and fast scrollers don't wait.",
      fix: "Fix: open on the finished meal.",
    },
    pair: { title: "Same hook. Posted twice.", by: "on TikTok", first: "Posted first", again: "Posted again", views: (v: string) => `${v} views` },
  },
  checkout: {
    howTitle: "How your trial works",
    today: "Today",
    todayTitle: "Everything unlocked for $1",
    todayLine: "1,000 simulated viewers and your first Test.",
    reminderTitle: "A reminder email",
    reminderLine: "The day before your trial ends.",
    chargeTitle: (plan: Plan) => `${plan.name}, ${plan.price}${plan.priceSuffix}`,
    chargeLine: "Cancel before and you pay nothing more.",
    /** The charge row's control (F4, spec 2026-12-11): the plans open under the row. Read out as "Change plan". */
    change: "Change",
    changeLabel: "Change plan",
    plans: "Plans",
    /**
     * The case card between the timeline and the email (F7), read from the Sierra pair's data: the numbers, then the
     * source under them. Two lines that each fit a 390 px phone.
     */
    proof: {
      views: (first: string, again: string) => `${first} views, then ${again}.`,
      by: (handle: string) => `${handle} on TikTok`,
    },
    emailLabel: "Email",
    emailHelp: "Your login and the reminder go here.",
    continue: "Continue",
    cardTitle: "Start your trial",
    /** A refused trial (`trialApplied: false`): the checkout modal's own title for it (`checkout-modal.tsx`). */
    deniedTitle: (plan: Plan) => `Get ${plan.name}`,
    changeEmail: "Change email",
    secured: "Secured by Whop. Cancel anytime in Settings.",
    failed: "Checkout didn't open. Try again in a minute.",
    close: "Close",
  },
} as const;

/**
 * The locked screen's button and line: the trial's (the price said once, in the line: "$1 for 3 days, then $49/mo"),
 * or the plan's when the prepared checkout refused the trial. The refused line is the checkout modal's denied sentence
 * (`checkout-modal.tsx`) with a full stop where the modal has a dash.
 */
export function lockedPrice(plan: Plan, trialApplied: boolean): { button: string; line: string } {
  const monthly = `${plan.price}${plan.priceSuffix}`;
  if (trialApplied) return { button: V3_WORDS.locked.button, line: `${TRIAL.price} for ${TRIAL.days} days, then ${monthly}. Cancel anytime.` };
  return {
    button: `Get ${plan.name} for ${monthly}`,
    line: `Your account has already used its ${TRIAL.price} trial. ${plan.name} is ${monthly}.`,
  };
}
