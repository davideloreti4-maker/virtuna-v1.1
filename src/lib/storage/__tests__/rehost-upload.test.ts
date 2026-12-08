/** @vitest-environment node */

/**
 * The re-host upload against a real HTTP server standing in for Supabase Storage.
 *
 * Nothing of ours is faked: the real supabase-js storage client, the real undici `fetch` and the real logger (read
 * where it writes, the console). The only stand-in is the far end of the wire, a local server that answers the way
 * Supabase Storage did when it was measured on 2026-12-08: a 200 with `{Key, Id}`, or, one byte over the project's
 * 50 MiB cap, an HTTP 400 carrying `{"statusCode":"413", …, "code":"EntityTooLarge"}`. "Drops the connection" is a
 * socket destroyed mid-request, which is what produced the paid @garyvee build's two `fetch failed` uploads
 * (2026-12-07: neither request ever reached Supabase's edge logs).
 */

import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { uploadRehost } from "../rehost-upload";

type Reply = "ok" | "drop" | "too-large";

let server: Server;
let base = "";
const replies: Reply[] = [];
const received: Array<{ path: string; bytes: number; contentType: string | undefined }> = [];

async function readBody(req: IncomingMessage): Promise<number> {
  let n = 0;
  for await (const chunk of req) n += (chunk as Buffer).byteLength;
  return n;
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const reply = replies.shift() ?? "ok";
    if (reply === "drop") {
      // The connection dies under the upload: no status line, no body.
      req.socket.destroy();
      return;
    }
    const bytes = await readBody(req);
    const path = decodeURIComponent((req.url ?? "").replace(/^\/storage\/v1\/object\/videos\//, ""));
    received.push({ path, bytes, contentType: req.headers["content-type"] });
    res.setHeader("content-type", "application/json");
    if (reply === "too-large") {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          statusCode: "413",
          error: "Payload too large",
          message: "The object exceeded the maximum allowed size",
          code: "EntityTooLarge",
        }),
      );
      return;
    }
    res.end(JSON.stringify({ Key: `videos/${path}`, Id: "obj-1" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

afterEach(() => {
  replies.length = 0;
  received.length = 0;
  vi.restoreAllMocks();
});

function bucket() {
  return createClient(base, "service-role-key", { auth: { autoRefreshToken: false, persistSession: false } }).storage.from(
    "videos",
  );
}

/** The logger's lines as written to the console, parsed (dev format: `[ts] LEVEL msg {json}`). */
function logLines(spy: { mock: { calls: unknown[][] } }, msg: string): Array<Record<string, unknown>> {
  return spy.mock.calls
    .map((c) => String(c[0]))
    .filter((l) => l.includes(` ${msg} `))
    .map((l) => JSON.parse(l.slice(l.indexOf("{"))) as Record<string, unknown>);
}

const MP4 = new Uint8Array(1_649_678).buffer; // the size of the reel that made it through on 2026-12-07

describe("uploadRehost", () => {
  it("uploads the bytes to the path as video/mp4", async () => {
    replies.push("ok");
    await uploadRehost(bucket(), "calibrate-temp/a.mp4", MP4, "bake-watch");
    expect(received).toEqual([{ path: "calibrate-temp/a.mp4", bytes: 1_649_678, contentType: "video/mp4" }]);
  });

  it("a dropped connection is retried once, and the retry's upload is the one kept", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    replies.push("drop", "ok");
    await uploadRehost(bucket(), "calibrate-temp/b.mp4", MP4, "bake-watch");
    expect(received).toEqual([{ path: "calibrate-temp/b.mp4", bytes: 1_649_678, contentType: "video/mp4" }]);

    const [failed] = logLines(warn, "rehost_upload_failed");
    expect(failed).toMatchObject({ kind: "bake-watch", bytes: 1_649_678, attempt: 1, status: null, retrying: true });
    expect(failed!.error).toBe("fetch failed");
    // The reason undici keeps under `cause`, which "fetch failed" alone never said.
    expect(String(failed!.cause)).toMatch(/other side closed|ECONNRESET|socket hang up|EPIPE/);
    expect(typeof failed!.elapsed_ms).toBe("number");
  });

  it("two dropped connections throw, naming the cause, after two attempts", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    replies.push("drop", "drop");
    const err = await uploadRehost(bucket(), "calibrate-temp/c.mp4", MP4, "bake-watch").then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toMatch(/^re-host upload failed: fetch failed \(.+\)$/);
    expect(received).toEqual([]);
    const lines = logLines(warn, "rehost_upload_failed");
    expect(lines.map((l) => [l.attempt, l.retrying])).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it("an answer from storage (over the 50 MiB cap) is final: no retry, the message as storage gave it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    replies.push("too-large", "ok");
    const err = await uploadRehost(bucket(), "remix-temp/d.mp4", MP4, "remix").then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(err!.message).toBe("re-host upload failed: The object exceeded the maximum allowed size");
    expect(received).toHaveLength(1);
    const [failed] = logLines(warn, "rehost_upload_failed");
    expect(failed).toMatchObject({ kind: "remix", bytes: 1_649_678, attempt: 1, status: 400, retrying: false });
    expect(failed!.cause).toBeNull();
  });

  it("never writes the upload path to the log (an owner's path carries their id)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    replies.push("drop", "drop");
    await uploadRehost(bucket(), "user-123/instagram-req.mp4", MP4, "link-run").catch(() => {});
    const logged = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("rehost_upload_failed");
    expect(logged).not.toContain("user-123");
  });
});
