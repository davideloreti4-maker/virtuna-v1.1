/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";

import { cookieSaysOn } from "@/lib/funnel-next/switch";

import { FIELD_ROOM_ATTR, FIELD_ROOM_SCRIPT } from "../field-room";

/* The script as the browser runs it while it reads the page, against the document's real cookie jar. */
const run = () => new Function(FIELD_ROOM_SCRIPT)();
const clearCookies = () => {
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0]!.trim();
    if (name) document.cookie = `${name}=; max-age=0; path=/`;
  }
};

afterEach(() => {
  clearCookies();
  document.documentElement.removeAttribute(FIELD_ROOM_ATTR);
});

describe("FieldRoom's script (marks <html> while the funnel is on, before the first paint)", () => {
  it.each([
    ["funnel_v2=1", true],
    ["a=b; funnel_v2=1", true],
    ["funnel_v2=1; sb-x-auth-token=y", true],
    ["funnel_v2=0", false],
    ["funnel_v2=", false],
    ["my_funnel_v2=1", false],
    ["", false],
    // v3 replaces the handle-first funnel: no room for v2's field while v3 is on.
    ["funnel_v2=1; funnel_v3=1", false],
    ["funnel_v3=1", false],
  ])("cookie %j: marked %s, as the page's own switch reads it", (jar, on) => {
    for (const c of jar.split("; ").filter(Boolean)) document.cookie = `${c}; path=/`;
    run();
    expect(document.documentElement.hasAttribute(FIELD_ROOM_ATTR)).toBe(on);
    expect(cookieSaysOn(document.cookie)).toBe(on);
  });
});
