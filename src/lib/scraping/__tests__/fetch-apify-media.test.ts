/** @vitest-environment node */

/**
 * fetchApifyMedia against a real HTTP server that answers like Apify's key-value store (measured
 * 2026-11-30): the record URL carries `?signature=…`, and a token in a broken second `?token=` is not
 * read, so the old `${url}?token=` download 403'd. The server only lets the token through when it is
 * actually readable — from the Authorization header or a well-formed `token` param.
 */

import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { fetchApifyMedia } from "../fetch-apify-media";

const TOKEN = "apify_api_test_token";
const seen: Array<{ url: string; auth: string | undefined }> = [];
let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push({ url: req.url ?? "", auth: req.headers.authorization });
    const url = new URL(req.url ?? "/", "http://x");
    const authed = req.headers.authorization === `Bearer ${TOKEN}` || url.searchParams.get("token") === TOKEN;
    if (!authed) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { type: "insufficient-permissions" } }));
      return;
    }
    res.writeHead(200, { "Content-Type": "video/mp4" });
    res.end(Buffer.from("mp4-bytes"));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

afterEach(() => {
  seen.length = 0;
  vi.unstubAllEnvs();
});

const record = "/v2/key-value-stores/kv1/records/video-1.mp4";

describe("fetchApifyMedia", () => {
  it("downloads a signed record URL: the token goes in the header, never into the URL", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    const res = await fetchApifyMedia(`${base}${record}?signature=abc`);
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe("mp4-bytes");
    expect(seen).toEqual([{ url: `${record}?signature=abc`, auth: `Bearer ${TOKEN}` }]);
  });

  it("downloads an unsigned record URL the same way", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    expect((await fetchApifyMedia(`${base}${record}`)).status).toBe(200);
    expect(seen[0]!.url).toBe(record);
  });

  it("the old shape is what failed: a second `?token=` on a signed URL is not read (403)", async () => {
    const res = await fetch(`${base}${record}?signature=abc?token=${TOKEN}`);
    expect(res.status).toBe(403);
  });
});
