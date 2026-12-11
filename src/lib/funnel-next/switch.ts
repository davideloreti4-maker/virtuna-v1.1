/**
 * The new funnel's switch (spec 2026-12-07 §2). `FUNNEL_V2` is a server setting: `off` (today's flow),
 * `preview` (only a browser that opened `/?funnel=v2`), `on` (everyone). The proxy carries the answer to the
 * browser in the `funnel_v2` cookie, readable by client code (StartLink, the terms line). Pure.
 */
export type FunnelMode = "off" | "preview" | "on";

export const FUNNEL_COOKIE = "funnel_v2";
/** `/?funnel=v2` opts a browser in while the mode is `preview`. */
export const FUNNEL_PREVIEW_PARAM = "v2";
export const FUNNEL_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/** `FUNNEL_V3` (spec 2026-12-10): the same three modes, its own cookie. While v3 is on, v2 answers off. */
export const FUNNEL_V3_COOKIE = "funnel_v3";
/** `/?funnel=v3` opts a browser in while FUNNEL_V3 is `preview`. */
export const FUNNEL_V3_PREVIEW_PARAM = "v3";

export function funnelModeOf(raw: string | undefined): FunnelMode {
  return raw === "on" || raw === "preview" ? raw : "off";
}

/** What the proxy does with the cookie on a response, from the cookie's value (not its presence: the server
 *  and the browser both read "1", so any other value must not count as on). `previewParam`: which `?funnel=`
 *  value opts in (v2's by default). */
export function cookieAction(
  mode: FunnelMode,
  param: string | null,
  cookieValue: string | undefined,
  previewParam: string = FUNNEL_PREVIEW_PARAM,
): "set" | "clear" | "keep" {
  if (mode === "off") return cookieValue !== undefined ? "clear" : "keep";
  if (mode === "on") return cookieValue === "1" ? "keep" : "set";
  return param === previewParam && cookieValue !== "1" ? "set" : "keep";
}

/** The server's answer for one request. */
export function funnelOnFor(mode: FunnelMode, cookieValue: string | undefined): boolean {
  if (mode === "on") return true;
  return mode === "preview" && cookieValue === "1";
}

const ON = new RegExp(`(?:^|;\\s*)${FUNNEL_COOKIE}=1(?:;|$)`);
const ON_V3 = new RegExp(`(?:^|;\\s*)${FUNNEL_V3_COOKIE}=1(?:;|$)`);

/** The browser's v3 answer, from `document.cookie`. */
export function cookieSaysV3On(cookie: string): boolean {
  return ON_V3.test(cookie);
}

/** The browser's v2 answer, from `document.cookie`: its cookie, unless v3 is on (v3 replaces the handle-first
 *  funnel). */
export function cookieSaysOn(cookie: string): boolean {
  return ON.test(cookie) && !cookieSaysV3On(cookie);
}

/** v3's answer for a route handler, from the request's own `cookie` header. `mode` defaults to the server's
 *  FUNNEL_V3. */
export function funnelV3OnInRequest(
  cookieHeader: string | null,
  mode: FunnelMode = funnelModeOf(process.env.FUNNEL_V3),
): boolean {
  return funnelOnFor(mode, cookieSaysV3On(cookieHeader ?? "") ? "1" : undefined);
}

/** A route handler's v2 answer, from the request's own `cookie` header (no `next/headers` needed); false whenever
 *  v3 is on for the request. `v3Mode` defaults to the server's FUNNEL_V3. */
export function funnelOnInRequest(
  mode: FunnelMode,
  cookieHeader: string | null,
  v3Mode: FunnelMode = funnelModeOf(process.env.FUNNEL_V3),
): boolean {
  if (funnelV3OnInRequest(cookieHeader, v3Mode)) return false;
  return funnelOnFor(mode, ON.test(cookieHeader ?? "") ? "1" : undefined);
}
