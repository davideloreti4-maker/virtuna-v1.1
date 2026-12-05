/** /audience/current: a server redirect to the page of the audience new chats use, `guide=1` kept. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string } | null = { id: "u-1" };
let href = "/audience/aud-7";
const readCurrentHref = vi.fn(async (..._args: unknown[]) => href);
const client = { auth: { getUser: async () => ({ data: { user } }) } };

async function load() {
  vi.resetModules();
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client }));
  vi.doMock("@/lib/audience-next/read-audience-roster", () => ({ readCurrentHref }));
  return (await import("../page")).default;
}
const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });
async function thrown(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

beforeEach(() => {
  user = { id: "u-1" };
  href = "/audience/aud-7";
  readCurrentHref.mockClear();
});
afterEach(() => {
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("@/lib/audience-next/read-audience-roster");
  vi.resetModules();
});

describe("/audience/current", () => {
  it("redirects to the audience's page", async () => {
    const Page = await load();
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\/aud-7;/);
    expect(readCurrentHref).toHaveBeenCalledWith(client, "u-1");
  });
  it("keeps guide=1", async () => {
    const Page = await load();
    expect(await thrown(() => Page(search({ guide: "1" })))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\/aud-7\?guide=1;/);
  });
  it("none: the overview, guide=1 kept", async () => {
    href = "/audience";
    const Page = await load();
    expect(await thrown(() => Page(search({ guide: "1" })))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\?guide=1;/);
  });
  it("signed out: the overview, nothing read", async () => {
    user = null;
    const Page = await load();
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience;/);
    expect(readCurrentHref).not.toHaveBeenCalled();
  });
});
