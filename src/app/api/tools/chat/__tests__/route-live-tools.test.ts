import { post, readAll, requestAt, script, signInAnonymously, textRound } from "./turn-harness";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * route-live-tools.test.ts — the chat route under CHAT_APIFY_TOOLS (Part 2, Task 8): the flag binds the live tools
 * (read_video, find_videos, read_creator) and their directive line on a signed-in turn, never on a sealed visitor's,
 * and unset leaves the request without either. Real: the route and the loop. Faked: the harness's I/O (the database
 * and the Qwen client).
 */

const LIVE = ["read_video", "find_videos", "read_creator"];
const toolNames = (i = 0) => ((requestAt(i).tools as Array<{ function: { name: string } }> | undefined) ?? []).map((t) => t.function.name);
const system = (i = 0) => (requestAt(i).messages as Array<{ role: string; content: string }>)[0]!.content;

afterEach(() => vi.unstubAllEnvs());

describe("CHAT_APIFY_TOOLS", () => {
  it("unset: no live tool and no directive line", async () => {
    vi.stubEnv("CHAT_APIFY_TOOLS", "");
    script([textRound("ok")]);
    await readAll(await post({ ask: "why did this work?" }));
    for (const name of LIVE) expect(toolNames()).not.toContain(name);
    expect(system()).not.toContain("LIVE TOOLS");
  });

  it("on: a signed-in turn is offered the three, with the directive line", async () => {
    vi.stubEnv("CHAT_APIFY_TOOLS", "on");
    script([textRound("ok")]);
    await readAll(await post({ ask: "why did this work?" }));
    expect(toolNames()).toEqual(expect.arrayContaining(LIVE));
    expect(system()).toContain("LIVE TOOLS");
  });

  it("on, a sealed (anonymous) visitor: none, and no directive line", async () => {
    vi.stubEnv("CHAT_APIFY_TOOLS", "on");
    signInAnonymously();
    script([textRound("ok")]);
    await readAll(await post({ ask: "why did this work?" }));
    for (const name of LIVE) expect(toolNames()).not.toContain(name);
    expect(system()).not.toContain("LIVE TOOLS");
  });
});
