import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { validateBlock } from "@/lib/tools/block-registry";
import { webSourcesBlock } from "@/lib/tools/blocks";
import { NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";
import { WebSourcesBlockRenderer } from "@/components/thread/web-sources-block";

describe("web-sources block", () => {
  it("validates one to five http(s) sources, titles optional", () => {
    expect(validateBlock(webSourcesBlock([{ url: "https://a.com/x", title: "A" }, { url: "http://b.com" }])).ok).toBe(true);
  });
  it("caps at five", () => {
    const six = ["a", "b", "c", "d", "e", "f"].map((h) => ({ url: `https://${h}.com` }));
    expect(webSourcesBlock(six).props.sources).toHaveLength(5);
  });
  it("refuses no sources, or an address that is not http(s)", () => {
    expect(validateBlock({ type: "web-sources", props: { sources: [] } }).ok).toBe(false);
    expect(validateBlock({ type: "web-sources", props: { sources: [{ url: "javascript:alert(1)" }] } }).ok).toBe(false);
  });
  it("is never replayed to the model as a result", () => {
    expect(NON_RECORD_BLOCKS["web-sources"]).toMatch(/not a result/);
  });
  it("draws nothing in the legacy look", () => {
    expect(renderToStaticMarkup(<WebSourcesBlockRenderer />)).toBe("");
  });
});
