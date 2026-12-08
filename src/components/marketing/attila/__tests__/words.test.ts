import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WORDS } from "../words";

/** Every string in WORDS.hero, its functions called with stand-in figures (the covers' own "41.7B" among them). */
function heroWords(): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") out.push(String(v(...Array.from({ length: v.length }, () => "41.7B"))));
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(WORDS.hero);
  return out;
}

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
    expect(titleEnd).toBe("to get your next post to 1M\u00a0views.");
    expect(JSON.stringify({ ...WORDS, hero })).not.toMatch(/trained on|guarantee|go viral|\bmillion\b|\bbillion\b|you will get/i);
    // the window's caption says what the visitor does with the clone, before posting (owner 2026-12-08); the dataset is
    // the headline's
    expect(WORDS.hero.clone.line).toBe("Test your video on them before you post.");
    // the hero's other functions, exactly (the JSON guards above cannot see a function's words; the figures are passed
    // in from scale.ts and ledger-data.ts, never typed here)
    expect(WORDS.hero.pill.text("1,000")).toBe("Test your video on 1,000 audience clones");
    // a period after "Stop guessing", so "Steal" opens its own sentence (owner 2026-12-07, round 2)
    expect(WORDS.hero.sub.line("@paula.eatss", "767", "3.8 million")).toBe(
      "@paula.eatss had 767 followers when one video hit 3.8 million views. Stop guessing. Steal what already works and make it yours.",
    );
    expect(`@paula.eatss ${WORDS.hero.sub.after("767", "3.8 million")}`).toBe(WORDS.hero.sub.line("@paula.eatss", "767", "3.8 million"));
    // the strip of real posts under the button says what they are, not that their creators use Attila
    expect(WORDS.formats.title).toBe("Formats that blew up");
    expect(WORDS.formats.note("Dec 7, 2026")).toBe("Public TikTok posts, counted Dec 7, 2026. Their creators have no connection to Attila.");
    // never views "for creators": that would claim Attila produced them. The hero's every word, its functions' too
    // (JSON.stringify drops functions, so each is called with stand-in figures and its words checked as well)
    expect(heroWords().join(" ")).not.toMatch(/for creators/i);
    // and the page says what it cannot do, where a visitor asks (the questions)
    expect(WORDS.questions.canItTell.a).toMatch(/can’t tell you how many views you’ll get\. Nobody can\./);
    // Instagram: the library and a Reel's test, yes; the 1,000 viewers are still built from a TikTok account (the
    // audience build reads TikTok only until Instagram parity's second part merges)
    expect(WORDS.questions.instagram.a).toMatch(/built from a TikTok account today/);
  });
  it("names the pause control's two states", () => {
    expect(WORDS.pause).toEqual({ pause: "Pause animation", play: "Play animation" });
  });
  it("names the sections under the hero in a few words each, the close's price passed in", () => {
    expect(WORDS.steal.title).toBe("Steal what blew up.");
    expect(WORDS.viewers.title).toBe("Your 1,000 viewers.");
    expect(WORDS.close.titleEnd("$1")).toEqual(["Steal what works.", "Test it for $1."]);
    // the results' title says a number of days only when every card took that many
    expect(WORDS.results.titleEnd(45)).toBe("45 days later.");
    expect(WORDS.results.titleEnd(null)).toBe("Weeks later.");
    expect(WORDS.trust.line("4.9", "312", "Trustpilot")).toBe("4.9 · 312 reviews on Trustpilot");
    // a mock rating names no source (no real review platform beside a made-up figure)
    expect(WORDS.trust.line("4.9", "312")).toBe("4.9 · 312 reviews");
    // a mock entry says so, in every environment (owner 2026-12-08)
    expect(WORDS.trust.mock).toBe("Example");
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
