/**
 * The metering fetch, driven by the REAL OpenAI SDK against a local HTTP server that answers like
 * DashScope's compatible mode. The server is the only stand-in (the provider is the I/O boundary);
 * the SDK's own request building, SSE parsing and stream iteration all run for real — which is the
 * point, because the risk here is breaking what the SDK hands the caller.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import OpenAI from "openai";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { QwenUsage } from "../cost";
import { meteredFetch } from "../metered-fetch";

let server: Server;
let baseURL: string;
let lastBody: Record<string, unknown> = {};

const sse = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const chunk = (model: unknown, content: string, finish: string | null) => ({
  id: "c1",
  object: "chat.completion.chunk",
  created: 0,
  model,
  choices: [{ index: 0, delta: { content }, finish_reason: finish }],
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      lastBody = JSON.parse(raw);
      if (lastBody.model === "refused") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "bad request" } }));
        return;
      }
      if (req.url === "/v1/embeddings") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            object: "list",
            data: [{ object: "embedding", index: 0, embedding: [0.1, 0.2] }],
            model: lastBody.model,
            ...(lastBody.model === "no-usage" ? {} : { usage: { prompt_tokens: 40, total_tokens: 40 } }),
          }),
        );
        return;
      }
      if (lastBody.stream) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(sse(chunk(lastBody.model, "Hel", null)));
        res.write(sse(chunk(lastBody.model, "lo", "stop")));
        const options = lastBody.stream_options as { include_usage?: boolean } | undefined;
        if (options?.include_usage) {
          res.write(sse({ id: "c1", object: "chat.completion.chunk", created: 0, model: lastBody.model, choices: [], usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } }));
        }
        res.end("data: [DONE]\n\n");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "c1",
          object: "chat.completion",
          created: 0,
          model: lastBody.model,
          choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

type Seen = Array<{ model: string; usage: QwenUsage | undefined }>;
const clientFor = (seen: Seen) =>
  new OpenAI({
    apiKey: "test",
    baseURL,
    maxRetries: 0,
    fetch: meteredFetch({ onUsage: (model, usage) => seen.push({ model, usage }) }),
  });
const settle = () => new Promise((r) => setTimeout(r, 30));

describe("meteredFetch", () => {
  it("reads usage off a plain JSON completion and leaves the answer alone", async () => {
    const seen: Seen = [];
    const res = await clientFor(seen).chat.completions.create({ model: "qwen4-max", messages: [{ role: "user", content: "hi" }] });
    await settle();
    expect(res.choices[0]?.message.content).toBe("Hello");
    expect(seen).toEqual([{ model: "qwen4-max", usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 } }]);
  });

  it("asks a stream for usage, records it once, and hides the usage-only chunk from the caller", async () => {
    const seen: Seen = [];
    const stream = await clientFor(seen).chat.completions.create({
      model: "qwen4-max",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
    });
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    await settle();
    expect((lastBody.stream_options as { include_usage?: boolean }).include_usage).toBe(true);
    expect(chunks).toHaveLength(2);
    expect(chunks.every((c) => c.choices.length === 1)).toBe(true);
    expect(chunks.map((c) => c.choices[0]?.delta.content).join("")).toBe("Hello");
    expect(seen).toEqual([{ model: "qwen4-max", usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } }]);
  });

  it("passes the usage chunk through when the caller asked for it", async () => {
    const seen: Seen = [];
    const stream = await clientFor(seen).chat.completions.create({
      model: "qwen4-max",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
      stream_options: { include_usage: true },
    });
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    await settle();
    expect(chunks).toHaveLength(3);
    expect(chunks[2]?.choices).toEqual([]);
    expect(seen).toHaveLength(1);
  });

  it("records exactly once when the caller stops reading early", async () => {
    const seen: Seen = [];
    const stream = await clientFor(seen).chat.completions.create({
      model: "qwen4-max",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
    });
    for await (const _c of stream) break;
    await settle();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.model).toBe("qwen4-max");
  });

  it("records nothing for a call the provider refused", async () => {
    const seen: Seen = [];
    await expect(
      clientFor(seen).chat.completions.create({ model: "refused", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toThrow();
    await settle();
    expect(seen).toEqual([]);
  });
  // `encoding_format: "float"` as the real caller sends it (grounding/embedder.ts): without it the SDK asks
  // for base64 and decodes the reply itself.
  it("reads usage off an embeddings reply and leaves the vectors alone", async () => {
    const seen: Seen = [];
    const res = await clientFor(seen).embeddings.create({ model: "text-embedding-v4", input: ["hi"], encoding_format: "float" });
    await settle();
    expect(res.data.map((d) => d.embedding)).toEqual([[0.1, 0.2]]);
    expect(seen).toEqual([{ model: "text-embedding-v4", usage: { prompt_tokens: 40, completion_tokens: 0 } }]);
  });

  it("records an embeddings reply with no usage once, without usage, and a refused one not at all", async () => {
    const seen: Seen = [];
    await clientFor(seen).embeddings.create({ model: "no-usage", input: ["hi"], encoding_format: "float" });
    await expect(clientFor(seen).embeddings.create({ model: "refused", input: ["hi"], encoding_format: "float" })).rejects.toThrow();
    await settle();
    expect(seen).toEqual([{ model: "no-usage", usage: undefined }]);
  });
});
