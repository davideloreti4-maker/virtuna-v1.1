/**
 * `/remix/[id]` exists only in the new look AND with the remix page's own switch on (remix page spec §1): with either
 * off it answers not found, so the app renders exactly as before. Both flags are build-time constants, so each case
 * loads the route fresh with them set the way that build would have them. Nothing else is stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";

vi.setConfig({ testTimeout: 30_000 });

async function load(newLook: boolean, remixPage: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: newLook }));
  vi.doMock("@/lib/flags/remix-page", () => ({ REMIX_PAGE_ENABLED: remixPage }));
  const page = await import("../[id]/page");
  const loading = await import("../[id]/loading");
  return { Page: page.default, Loading: loading.default };
}

const props = (id: string, search: Record<string, string | string[]> = {}) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(search),
});

/** What Next throws for notFound(): an error whose digest names the outcome. */
async function thrown(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

afterEach(() => {
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/flags/remix-page");
  vi.resetModules();
});

describe("either flag off", () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
  ])("new look %s, remix page %s: not found, and no loading frame", async (newLook, remixPage) => {
    const { Page, Loading } = await load(newLook, remixPage);
    expect(await thrown(() => Page(props("tomRemixDev1")))).toMatch(/NEXT_HTTP_ERROR_FALLBACK;404/);
    expect(Loading()).toBeNull();
  });
});

describe("both on", () => {
  type Props = { blueprintId: string; initialVersion: number | null };
  const propsOf = (element: unknown) => (element as { props: Props }).props;

  it("renders the remix page for that blueprint, at the version in the address", async () => {
    const { Page } = await load(true, true);
    const element = await Page(props("tomRemixDev1", { v: "1" }));
    expect(isValidElement(element)).toBe(true);
    expect(propsOf(element)).toEqual({ blueprintId: "tomRemixDev1", initialVersion: 1 });
  });

  it.each([[{}], [{ v: "" }], [{ v: "two" }], [{ v: "-1" }], [{ v: ["1", "2"] }]])(
    "asks for no version unless the address holds a plain number (%j)",
    async (search) => {
      const { Page } = await load(true, true);
      const element = await Page(props("tomRemixDev1", search as Record<string, string | string[]>));
      const expected = Array.isArray((search as { v?: unknown }).v) ? 1 : null;
      expect(propsOf(element).initialVersion).toBe(expected);
    },
  );

  it("the loading frame while the page resolves", async () => {
    const { Loading } = await load(true, true);
    expect(isValidElement(Loading())).toBe(true);
  });
});
