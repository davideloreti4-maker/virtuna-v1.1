import { afterEach, describe, expect, it, vi } from "vitest";

/* Stood in for: only the new-look flag (a build-time value). */
const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/flags/new-look", () => ({
  get NEW_LOOK_ENABLED() {
    return flag.on;
  },
}));

import { WORDS } from "@/components/marketing/attila/words";
import { generateMetadata } from "../page";

afterEach(() => {
  flag.on = true;
});

/**
 * A shared link shows openGraph/twitter, not the tab title. Next replaces a parent's openGraph and twitter objects
 * whole when a page sets them, so the page restates the root layout's other share fields; it sets no `images`, so the
 * segment's opengraph-image still fills them.
 */
describe("/ metadata", () => {
  it("new look: the share previews carry the landing's words, and keep the root's other share fields", () => {
    const m = generateMetadata();
    expect(m.title).toBe(WORDS.meta.title);
    expect(m.description).toBe(WORDS.meta.description);
    expect(m.openGraph).toMatchObject({
      title: WORDS.meta.title,
      description: WORDS.meta.description,
      url: "https://attilalabs.com",
      siteName: "Attila",
      locale: "en_US",
      type: "website",
    });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: WORDS.meta.title, description: WORDS.meta.description });
    expect(m.openGraph).not.toHaveProperty("images");
    expect(m.twitter).not.toHaveProperty("images");
  });

  it("flag off: the legacy page's own title and description, nothing else", () => {
    flag.on = false;
    expect(generateMetadata()).toEqual({
      title: "Attila — Know if it'll pop before you post",
      description:
        "Attila simulates how your audience reacts to a TikTok before you post it — so you know if it'll pop, and why.",
    });
  });
});
