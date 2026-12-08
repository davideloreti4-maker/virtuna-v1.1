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

export function funnelModeOf(raw: string | undefined): FunnelMode {
  return raw === "on" || raw === "preview" ? raw : "off";
}

/** What the proxy does with the cookie on a response, from the cookie's value (not its presence: the server
 *  and the browser both read "1", so any other value must not count as on). */
export function cookieAction(mode: FunnelMode, param: string | null, cookieValue: string | undefined): "set" | "clear" | "keep" {
  if (mode === "off") return cookieValue !== undefined ? "clear" : "keep";
  if (mode === "on") return cookieValue === "1" ? "keep" : "set";
  return param === FUNNEL_PREVIEW_PARAM && cookieValue !== "1" ? "set" : "keep";
}

/** The server's answer for one request. */
export function funnelOnFor(mode: FunnelMode, cookieValue: string | undefined): boolean {
  if (mode === "on") return true;
  return mode === "preview" && cookieValue === "1";
}

const ON = new RegExp(`(?:^|;\\s*)${FUNNEL_COOKIE}=1(?:;|$)`);

/** The browser's answer, from `document.cookie`. */
export function cookieSaysOn(cookie: string): boolean {
  return ON.test(cookie);
}

/** A route handler's answer, from the request's own `cookie` header (no `next/headers` needed). */
export function funnelOnInRequest(mode: FunnelMode, cookieHeader: string | null): boolean {
  return funnelOnFor(mode, cookieSaysOn(cookieHeader ?? "") ? "1" : undefined);
}
