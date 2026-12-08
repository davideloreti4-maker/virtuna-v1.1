import { describe, expect, it } from "vitest";
import { readBuildStream, type BuildEvent } from "../build-stream";

async function eventsOf(text: string): Promise<BuildEvent[]> {
  const out: BuildEvent[] = [];
  for await (const e of readBuildStream(new Response(text).body!)) out.push(e);
  return out;
}

describe("readBuildStream: what the funnel's card 4 and its unreadable card read", () => {
  it("evidence keeps the account's name and followers", async () => {
    const [e] = await eventsOf(
      'event: evidence\ndata: {"handle":"nia.tests","displayName":"Nia","avatarUrl":"https://x.example/a.jpg","followerCount":12400,"videos":[{"coverUrl":"https://x.example/c.jpg","views":5}]}\n\n',
    );
    expect(e).toEqual({ type: "evidence", handle: "nia.tests", name: "Nia", followers: 12400, picture: "https://x.example/a.jpg", covers: ["https://x.example/c.jpg"], count: 1 });
  });
  it("no name or a non-number follower count: null", async () => {
    const [e] = await eventsOf('event: evidence\ndata: {"handle":"nia.tests","displayName":"","followerCount":"12k","videos":[]}\n\n');
    expect(e).toMatchObject({ name: null, followers: null });
  });
  it("an error says whether the account was unreadable", async () => {
    const events = await eventsOf(
      'event: error\ndata: {"message":"Calibration failed. Check the handle and try again.","retry":true,"unreadable":true}\n\n' +
        'event: error\ndata: {"message":"That is on our side.","retry":true}\n\n',
    );
    expect(events).toEqual([
      { type: "error", message: "Calibration failed. Check the handle and try again.", unreadable: true },
      { type: "error", message: "That is on our side.", unreadable: false },
    ]);
  });
});
