/**
 * The usage scope is real AsyncLocalStorage — nothing here is faked. The case that matters most is
 * the streaming one: a route returns its Response at once and the model calls run later, inside the
 * stream's start(); those calls must still know whose request they belong to.
 */
import { describe, expect, it } from "vitest";
import {
  UNATTRIBUTED,
  currentUsageTag,
  metered,
  noteDelivered,
  noteUsageUser,
  trackUsageWrite,
  withUsageAction,
} from "../usage-context";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("usage scope", () => {
  it("is unattributed outside any metered request", () => {
    expect(currentUsageTag()).toEqual({ requestId: null, userId: null, action: UNATTRIBUTED, delivered: false });
    expect(noteDelivered("hooks")).toBeNull();
  });

  it("attributes a request once the gate names the user and action; the first action wins", async () => {
    const tag = await metered(async () => {
      expect(currentUsageTag()).toMatchObject({ userId: null, action: UNATTRIBUTED });
      noteUsageUser("u1", "chat");
      noteUsageUser("u2", "hooks");
      await tick();
      return currentUsageTag();
    })();
    expect(tag).toMatchObject({ userId: "u1", action: "chat", delivered: false });
    expect(tag.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("follows work into a streaming body that runs after the handler returned", async () => {
    const handler = metered(async () => {
      noteUsageUser("u1", "score");
      return new ReadableStream<string>({
        async start(controller) {
          await tick();
          const tag = currentUsageTag();
          controller.enqueue(`${tag.action}:${tag.userId}`);
          controller.close();
        },
      });
    });
    const body = await handler();
    const { value } = await body.getReader().read();
    expect(value).toBe("score:u1");
  });

  it("tags a skill's calls with the skill inside a chat turn, sharing the request", async () => {
    await metered(async () => {
      noteUsageUser("u1", "chat");
      const outer = currentUsageTag();
      const inner = await withUsageAction("hooks", async () => {
        await tick();
        return currentUsageTag();
      });
      expect(inner).toMatchObject({ action: "hooks", userId: "u1", requestId: outer.requestId });
      expect(currentUsageTag().action).toBe("chat");
    })();
  });

  it("marks only the delivered action, and hands back the writes to wait for", async () => {
    await metered(async () => {
      noteUsageUser("u1", "chat");
      const write = Promise.resolve("row");
      trackUsageWrite(write);
      const noted = noteDelivered("hooks");
      expect(noted?.pending).toEqual([write]);
      expect(currentUsageTag().delivered).toBe(false);
      await withUsageAction("hooks", async () => {
        expect(currentUsageTag().delivered).toBe(true);
      });
    })();
  });

  it("keeps concurrent requests apart", async () => {
    const run = (user: string) =>
      metered(async () => {
        noteUsageUser(user, "read");
        await tick();
        return currentUsageTag();
      })();
    const [a, b] = await Promise.all([run("a"), run("b")]);
    expect(a.userId).toBe("a");
    expect(b.userId).toBe("b");
    expect(a.requestId).not.toBe(b.requestId);
  });
});
