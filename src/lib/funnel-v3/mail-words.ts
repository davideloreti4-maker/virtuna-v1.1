export const MAIL_WORDS = {
  abandoned: {
    subject: "Your audience is still ready to build",
    preheader: "1,000 simulated viewers, set up for you. $1 for 3 days.",
    title: "Your audience is still ready to build",
    lines: (noAccount: boolean) => [
      `Attila set up 1,000 simulated viewers who watch like your ${noAccount ? "niche" : "audience"}, and your first Test.`,
      "Build it for $1. The trial runs 3 days; cancel before and you pay nothing more.",
    ],
    button: "Build my audience for $1",
  },
  reminder: {
    subject: "Your trial ends tomorrow",
    preheader: "Cancel in Settings if you don't want to keep Attila.",
    title: "Your trial ends tomorrow",
    lines: (date: string, plan: string, price: string) => [`${date}: ${plan}, ${price}, only if you keep it.`, "Cancel in Settings before then and you pay nothing more."],
    button: "Cancel in Settings",
  },
} as const;
