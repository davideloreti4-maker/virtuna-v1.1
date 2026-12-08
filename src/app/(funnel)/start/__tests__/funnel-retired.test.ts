/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined) }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => { throw new Error("today's /start"); } }));

import StartPage from "../page";

afterEach(() => {
  vi.unstubAllEnvs();
  jar.value = undefined;
});

describe("/start with the funnel on", () => {
  it("sends the visitor to the landing's field", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    await expect(StartPage()).rejects.toThrow(/^redirect:\/$/);
  });
  it("previewed (preview, and this browser's cookie): the same", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    jar.value = "1";
    await expect(StartPage()).rejects.toThrow(/^redirect:\/$/);
  });
  it("off, or preview without the cookie: today's /start runs", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    await expect(StartPage()).rejects.toThrow("today's /start");
    vi.stubEnv("FUNNEL_V2", "off");
    jar.value = "1";
    await expect(StartPage()).rejects.toThrow("today's /start");
  });
});
