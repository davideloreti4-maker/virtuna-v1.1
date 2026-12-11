// src/lib/tools/router/route-schema.ts
/**
 * The router's answer (spec 2026-12-10-router-askback-tools-design.md §3). One qwen3.8-flash call returns this
 * under a strict json_schema. "None" is "" or 0 on the wire (nullable unions are not probed on DashScope);
 * parseRoute maps both to null. `anchor` is a card id the router was shown ("c2"), never a line it wrote: code
 * resolves it to the exact line (decide.ts). `source` is reserved for Part 4's evidence map.
 */
import { stripModelOutput } from "@/lib/engine/utils/strip";

export const ROUTES = ["chat", "hooks", "ideas", "script", "remix", "test", "account", "explore"] as const;
export type RouteName = (typeof ROUTES)[number];
export const GENERATOR_ROUTES = ["ideas", "hooks", "script"] as const;
export type GeneratorRoute = (typeof GENERATOR_ROUTES)[number];
export const FIELD_ROUTES = ["remix", "test", "account", "explore"] as const;
export type FieldRoute = (typeof FIELD_ROUTES)[number];
export const MISSING = ["topic", "link", "video", "niche"] as const;
export type MissingValue = (typeof MISSING)[number];

export interface Route {
  route: RouteName;
  topic: string | null;
  count: number | null;
  source: string | null;
  anchor: string | null;
  rewrite: boolean;
  also_answer: boolean;
  missing: MissingValue[];
  confidence: number;
}

export const ROUTE_RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "route",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["route", "topic", "count", "anchor", "rewrite", "source", "also_answer", "missing", "confidence"],
      properties: {
        route: { type: "string", enum: [...ROUTES] },
        topic: { type: "string" },
        count: { type: "integer" },
        anchor: { type: "string" },
        rewrite: { type: "boolean" },
        source: { type: "string" },
        also_answer: { type: "boolean" },
        missing: { type: "array", items: { type: "string", enum: [...MISSING] } },
        confidence: { type: "number" },
      },
    },
  },
} as const;

export const TOPIC_CAP = 200;
export const MAX_COUNT = 20;

export const isGeneratorRoute = (r: string): r is GeneratorRoute => (GENERATOR_ROUTES as readonly string[]).includes(r);
export const isFieldRoute = (r: string): r is FieldRoute => (FIELD_ROUTES as readonly string[]).includes(r);

/** The router's raw text → a Route, or null when it is not one (the caller then falls back). */
export function parseRoute(raw: string): Route | null {
  let value: unknown;
  try {
    value = JSON.parse(stripModelOutput(raw));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  if (typeof o.route !== "string" || !(ROUTES as readonly string[]).includes(o.route)) return null;
  const text = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
  const topic = text(o.topic);
  const count =
    typeof o.count === "number" && Number.isInteger(o.count) && o.count > 0 && o.count <= MAX_COUNT ? o.count : null;
  const confidence =
    typeof o.confidence === "number" && Number.isFinite(o.confidence) ? Math.min(1, Math.max(0, o.confidence)) : 0;
  const missing = Array.isArray(o.missing)
    ? [...new Set(o.missing.filter((m): m is MissingValue => (MISSING as readonly unknown[]).includes(m)))]
    : [];
  return {
    route: o.route as RouteName,
    topic: topic ? topic.slice(0, TOPIC_CAP) : null,
    count,
    source: text(o.source),
    anchor: text(o.anchor),
    rewrite: o.rewrite === true,
    also_answer: o.also_answer === true,
    missing,
    confidence,
  };
}
