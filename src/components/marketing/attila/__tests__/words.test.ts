import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WORDS } from "../words";

describe("WORDS", () => {
  const text = JSON.stringify(WORDS);
  it("types no price, trial length or credit count (those come from pricing)", () => {
    // The cost table's prices are what hiring people costs, not ours: the one place a typed price is right.
    // The word "credits" is fine ("What credits buy, on every plan"); a count of them ("50 credits", "1 credit") is not.
    const ours = JSON.stringify({ ...WORDS, offer: { ...WORDS.offer, cost: [] } });
    expect(ours).not.toMatch(/\$\d|\b\d+ days\b|\b\d[\d,]*\s*credits?\b/);
  });
  it("uses the owner's button words and none of the retired ones", () => {
    expect(WORDS.action.start).toBe("Simulate my audience");
    expect(text).not.toMatch(/Build my 1,000 viewers|Free to build|creator cheat code|Maven/i);
  });
  it("names the pause control's two states", () => {
    expect(WORDS.pause).toEqual({ pause: "Pause animation", play: "Play animation" });
  });
  it("names the band's parts", () => {
    expect(WORDS.why).toMatchObject({ posted: "Posted", views: "Views", done: "Done", hoursLabel: "Hours since posting" });
    expect(WORDS.why.hours(0)).toBe("0 h");
    expect(WORDS.why.hours(48)).toBe("48 h");
    expect(WORDS.why.testedAgain(64)).toBe("Tested again: 64 of every 100 would stop to watch.");
    /* the step names are the live rows'; each row ends on its verdict */
    expect(WORDS.why.rows.map((r) => r.steps.at(-1))).toEqual(["It flopped.", "Post the one that hits."]);
  });
  it("sells nothing the app cannot do for everyone today", () => {
    expect(text).not.toMatch(/Edit the take|Keep score|learns your account/i);
  });
  it("gives the footer the header's anchors and the company's © line", () => {
    expect(WORDS.footer.nav).toEqual(WORDS.header.nav);
    expect(WORDS.footer.copyright).toBe("© 2026 Attila Labs");
    expect(WORDS.footer.navLabel).not.toBe(WORDS.header.navLabel); // two navigation landmarks, two names
  });
  it("links the footer only to pages the app has", () => {
    // Every page.tsx under src/app, as the URL it serves: route groups like (marketing) are not in the URL.
    const appDir = fileURLToPath(new URL("../../../../app", import.meta.url));
    const routes = readdirSync(appDir, { recursive: true, encoding: "utf8" })
      .filter((f) => /(^|[\\/])page\.tsx$/.test(f))
      .map((f) => "/" + f.split(/[\\/]/).slice(0, -1).filter((s) => !/^\(.*\)$/.test(s)).join("/"));
    expect(routes).toContain("/pricing"); // the walk itself works
    for (const link of WORDS.footer.links) expect(routes, link.href).toContain(link.href);
  });
});
