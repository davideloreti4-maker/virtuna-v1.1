import { describe, expect, it } from "vitest";
import { priceWords } from "@/components/marketing/attila/price-words";
import { TRIAL } from "@/lib/pricing";

describe("the landing's terms already match the handle-first funnel", () => {
  it("the free part first, then the dollar at the first Test", () => {
    const terms = priceWords().actionTerms;
    expect(terms).toContain(`${TRIAL.price} at your first test`);
    expect(terms.indexOf(TRIAL.price)).toBeGreaterThan(0);
  });
});
