import { describe, expect, it } from "vitest";

import { MAIL_WORDS } from "../mail-words";

describe("MAIL_WORDS", () => {
  it("the abandoned mail's button is the locked screen's (spec 2026-12-11, F3); its lines carry the $1", () => {
    expect(MAIL_WORDS.abandoned.button).toBe("Build my audience");
    expect(MAIL_WORDS.abandoned.lines(false).join(" ")).toContain("$1");
  });
  it("no em dash in any mail", () => {
    const words = [
      ...Object.values(MAIL_WORDS.abandoned).filter((v) => typeof v === "string"),
      ...MAIL_WORDS.abandoned.lines(true),
      ...MAIL_WORDS.abandoned.lines(false),
      ...Object.values(MAIL_WORDS.reminder).filter((v) => typeof v === "string"),
      ...MAIL_WORDS.reminder.lines("Dec 13", "Creator", "$49/mo"),
    ];
    for (const w of words) expect(w).not.toMatch(/—/);
  });
});
