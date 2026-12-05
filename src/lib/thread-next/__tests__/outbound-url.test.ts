import { describe, expect, it } from "vitest";

import { outboundUrl } from "../outbound-url";

describe("outboundUrl", () => {
  it("keeps a web address, trimmed", () => {
    expect(outboundUrl("  https://www.tiktok.com/@a/video/1 ")).toBe("https://www.tiktok.com/@a/video/1");
    expect(outboundUrl("http://example.com/x")).toBe("http://example.com/x");
  });
  it("keeps a path on this site, not a protocol-relative address", () => {
    expect(outboundUrl("/clips/a")).toBe("/clips/a");
    expect(outboundUrl("//evil.example/a")).toBeNull();
  });
  it.each([null, undefined, "", "   ", "tiktok", "javascript:alert(1)", "data:text/html,x", "ftp://x.com/a"])("refuses %s", (v) => {
    expect(outboundUrl(v)).toBeNull();
  });
});
