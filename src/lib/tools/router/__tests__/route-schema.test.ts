import { describe, expect, it } from "vitest";
import { parseRoute, ROUTE_RESPONSE_FORMAT, ROUTES } from "@/lib/tools/router/route-schema";

const full = {
  route: "hooks", topic: "meal prep for students", count: 5, anchor: "", rewrite: false,
  source: "", also_answer: false, missing: [], confidence: 0.92,
};

describe("parseRoute", () => {
  it("maps empty strings and 0 to null", () => {
    expect(parseRoute(JSON.stringify({ ...full, topic: "", count: 0 }))).toEqual({
      route: "hooks", topic: null, count: null, anchor: null, rewrite: false, source: null,
      also_answer: false, missing: [], confidence: 0.92,
    });
  });
  it("keeps a full route", () => {
    expect(parseRoute(JSON.stringify(full))).toMatchObject({ route: "hooks", topic: "meal prep for students", count: 5 });
  });
  it("strips a code fence the model added", () => {
    expect(parseRoute("```json\n" + JSON.stringify(full) + "\n```")?.route).toBe("hooks");
  });
  it("refuses an unknown route, a non-object and bad JSON", () => {
    expect(parseRoute(JSON.stringify({ ...full, route: "dance" }))).toBeNull();
    expect(parseRoute("[1,2]")).toBeNull();
    expect(parseRoute("not json")).toBeNull();
  });
  it("clamps confidence and drops a count outside 1..20 or not whole", () => {
    expect(parseRoute(JSON.stringify({ ...full, confidence: 3 }))?.confidence).toBe(1);
    expect(parseRoute(JSON.stringify({ ...full, confidence: -1 }))?.confidence).toBe(0);
    expect(parseRoute(JSON.stringify({ ...full, count: 50 }))?.count).toBeNull();
    expect(parseRoute(JSON.stringify({ ...full, count: 2.5 }))?.count).toBeNull();
  });
  it("keeps only known missing values, once each", () => {
    expect(parseRoute(JSON.stringify({ ...full, missing: ["topic", "topic", "colour"] }))?.missing).toEqual(["topic"]);
  });
  it("caps the topic at 200 characters", () => {
    expect(parseRoute(JSON.stringify({ ...full, topic: "x".repeat(500) }))?.topic).toHaveLength(200);
  });
  it("declares every field required and no extra keys", () => {
    const schema = ROUTE_RESPONSE_FORMAT.json_schema.schema;
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
    expect(schema.properties.route.enum).toEqual([...ROUTES]);
  });
});
