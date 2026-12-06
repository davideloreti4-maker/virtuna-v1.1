import { describe, expect, it } from "vitest";
import { homeWithQuery } from "../redirect-home";

describe("homeWithQuery", () => {
  it("keeps every query value, including ref", () => {
    expect(homeWithQuery({ ref: "K349Z4QP", src: "tt" })).toBe("/?ref=K349Z4QP&src=tt");
  });
  it("keeps repeated values", () => {
    expect(homeWithQuery({ a: ["1", "2"] })).toBe("/?a=1&a=2");
  });
  it("is plain / with no query", () => {
    expect(homeWithQuery({})).toBe("/");
  });
});
