import { describe, expect, it } from "vitest";

import { GROUPS, rowsHtml } from "../hero/film-markup";
import { SAMPLE } from "../sample";

describe("the film's Audience panel", () => {
  it("lays the ring out in the app's order, with the example account's shares and leave times", () => {
    expect(GROUPS.map((g) => g.name)).toEqual(["Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers", "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches"]);
    for (const g of GROUPS) {
      const s = SAMPLE.groups.find((x) => x.name === g.name)!;
      expect([g.share, g.left]).toEqual([s.share, s.goneBy]);
    }
  });
  it("lists who left (earliest first, the four gone by 0:03 in coral) and who stayed", () => {
    const html = rowsHtml(-1);
    const coral = [...html.matchAll(/<li class="c">.*?<b>(.*?)<\/b>/g)].map((m) => m[1]);
    expect(coral).toEqual(["Savers", "Fast scrollers", "Searchers", "From other niches"]);
    expect(html.indexOf("Sharers")).toBeLessThan(html.indexOf("Niche experts"));
    expect(html.match(/To the end/g)).toHaveLength(4);
  });
});
