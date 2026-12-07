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
  it("uses none of the retired words", () => {
    // the main action says the price since 2026-12-06 (price-words.ts headerAction): no button words here but "Open Attila"
    expect(WORDS.action).toEqual({ open: "Open Attila" });
    // the retired words stay out
    expect(text).not.toMatch(/Build my 1,000 viewers|Free to build|creator cheat code|Maven/i);
    // the badge that said "cheat code" gave way to the pill (owner 2026-12-07)
    expect(text).not.toMatch(/cheat code/i);
  });
  it("names a category, never a rank in one", () => {
    expect(WORDS.brand.line).toBe("The audience simulator for creators");
    expect(WORDS.meta.title).toContain(WORDS.brand.line.toLowerCase());
    // "#1", "number one", "best", "leading", "the only" and "first ever" are claims nothing on file backs, and ad
    // policy rejects them ("the first 3 seconds" of a video is not one)
    expect(text).not.toMatch(/#\s?1\b|number one|\bno\. ?1\b|\bbest\b|\bleading\b|world.s first|first ever|the only\b/i);
  });
  it("claims only what the code and the database back", () => {
    // no model or vendor is named in the page's words as something Attila is: the logo wall names them, from logos.ts,
    // and only the ones the code calls (logos.test.ts)
    expect(text).not.toMatch(/Qwen|Gemini|DeepSeek|GPT|Claude|OpenAI|Anthropic/);
    // no outcome is promised and no count is typed here (scale.ts holds them, each with where it was counted). One line
    // names a goal: the headline's grey half, as VolumeReel names its own ("to scale your app to $10K a month+"), owner
    // 2026-12-07. It is a goal ("to get…"), never a promise ("you will get…").
    const { titleEnd, ...hero } = WORDS.hero;
    expect(titleEnd).toBe("to get your next post to 1\u00a0million views.");
    expect(JSON.stringify({ ...WORDS, hero })).not.toMatch(/trained on|guarantee|go viral|\bmillion\b|\bbillion\b|you will get/i);
    // the one "trained on": the owner's model, trained on the owner's dataset (verified outside this repository,
    // owner 2026-12-07), in the window's caption, its count from scale.ts
    expect(WORDS.hero.clone.line(10)).toBe("By a model trained on 10 million viral videos.");
    // the hero's other functions, exactly (the JSON guards above cannot see a function's words; the figures are passed
    // in from scale.ts and ledger-data.ts, never typed here)
    expect(WORDS.hero.pill.text("1,000")).toBe("Test on 1,000 clones of your audience");
    expect(WORDS.hero.sub.line("@paula.eatss", "767", "3.8 million")).toBe(
      "@paula.eatss had 767 followers when one video hit 3.8 million views. Stop guessing: steal what already works and make it yours.",
    );
    expect(`@paula.eatss ${WORDS.hero.sub.after("767", "3.8 million")}`).toBe(WORDS.hero.sub.line("@paula.eatss", "767", "3.8 million"));
    // the library's own views, counted (controller 2026-12-07): never views "generated for creators", an outcome the
    // page cannot claim with no users yet
    expect(WORDS.hero.covers.line("41.7B")).toBe("41.7B views on the videos in the library");
    expect(WORDS.hero.covers.line("41.7B")).not.toMatch(/generated|for creators/i);
    // and the page says what it cannot do, where a visitor asks (the questions)
    expect(WORDS.questions.first.map((it) => it.a).join(" ")).toMatch(/can’t tell you how many views you’ll get\. Nobody can\./);
  });
  it("names the pause control's two states", () => {
    expect(WORDS.pause).toEqual({ pause: "Pause animation", play: "Play animation" });
  });
  it("names the band's parts", () => {
    expect(WORDS.why).toMatchObject({ posted: "Posted", views: "Views", done: "Done", hoursLabel: "Hours since posting" });
    expect(WORDS.why.hours(0)).toBe("0 h");
    expect(WORDS.why.hours(48)).toBe("48 h");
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
