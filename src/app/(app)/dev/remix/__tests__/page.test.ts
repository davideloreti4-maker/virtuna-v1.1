/**
 * /dev/remix: the production remix page's body on the real @tom run with the local design media (remix page
 * task 6, addendum §3). New look only; the flag is a build-time constant, so each case loads the page fresh with
 * the flag set the way that build would have it (as /dev/field's test does).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";
import type { RemixPageModel } from "@/lib/remix/page-model";

vi.setConfig({ testTimeout: 30_000 });

async function load(flag: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: flag }));
  return (await import("../page")).default;
}

const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });

/** What Next throws for notFound(): an error whose digest names the outcome. */
async function thrown(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

type Props = { model: RemixPageModel; startAt: number | null };
async function propsFor(params: Record<string, string> = {}): Promise<Props> {
  const Page = await load(true);
  const element = await Page(search(params));
  expect(isValidElement(element)).toBe(true);
  return (element as { props: Props }).props;
}

afterEach(() => {
  vi.doUnmock("@/lib/flags/new-look");
  vi.resetModules();
});

describe("/dev/remix", () => {
  it("is not found with the flag off", async () => {
    const Page = await load(false);
    expect(await thrown(() => Page(search()))).toMatch(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("opens on the fixture card's version, playing, with no verdict", async () => {
    const { model, startAt } = await propsFor();
    expect(model).toMatchObject({ version: 2, versionCount: 3, verdict: null, source: { handle: "tom", views: 39_800_000 } });
    expect(startAt).toBeNull();
    expect(model.beats.map((b) => b.name)).toEqual(["Hook", "Turn", "Payoff", "Close"]);
  });

  it("plays the local design media: beat stills, 30 scrub stills, 6 clips", async () => {
    const { model } = await propsFor();
    expect(model.beats.map((b) => b.still)).toEqual([
      "/sketch-local/tom/b0.jpg", "/sketch-local/tom/b1.jpg", "/sketch-local/tom/b2.jpg", "/sketch-local/tom/b3.jpg",
    ]);
    expect(model.media.scrub).toHaveLength(30);
    expect(model.media.scrub[7]!.url).toBe("/sketch-local/tom/scrub/s7.jpg");
    expect(model.media.clips.map((c) => c.url)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `/sketch-local/tom/clips/c${i}.mp4`));
  });

  it("?ver= picks the version with that version's own card, ?t= stands it paused, ?verdict=1 adds the design verdict", async () => {
    const { model, startAt } = await propsFor({ ver: "0", t: "9.5", verdict: "1" });
    expect(model.version).toBe(0);
    expect(model.production).not.toBeNull();
    expect(model.verdict).toEqual({ provenance: "projected", mode: "end", yours: 47, original: 41 });
    expect(startAt).toBe(9.5);
  });

  it("ignores a version or time that is not a number", async () => {
    const { model, startAt } = await propsFor({ ver: "x", t: "" });
    expect(model.version).toBe(2);
    expect(startAt).toBeNull();
  });
});
