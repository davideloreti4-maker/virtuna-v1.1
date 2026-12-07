/**
 * web-tool.test.ts — the chat's web tools. The Responses endpoint is the one I/O boundary, so it is the only
 * thing replaced (a fake `fetch`); the request building, the answer reading and every failure path are the
 * real code. A live call is in the PR's check, not here.
 */
import { describe, expect, it, vi } from "vitest";
import { MAX_WEB_CALLS, RESPONSES_URL, WEB_TIMEOUT_MS, answerOf, runWebTool, webRequest } from "../web-tool";

const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;

const answered = {
  output: [
    { type: "reasoning", summary: [] },
    { type: "web_search_call", status: "completed" },
    { type: "message", content: [{ type: "output_text", text: "Chicken thighs are €4.49 a kilo this week.\nSources: Lidl offers, lidl.de, 30 Nov 2026" }] },
  ],
};

describe("webRequest", () => {
  it("asks the big model to search, with the question and the brevity rule", () => {
    const req = webRequest("web_search", { question: " price of chicken thighs at Lidl " });
    if ("error" in req) throw new Error(req.error);
    expect(req.body.model).toBe("qwen4-max");
    expect(req.body.tools).toEqual([{ type: "web_search" }]);
    expect(req.body.input).toContain("Question: price of chicken thighs at Lidl");
    expect(req.body.input).toContain("at most two searches");
    // Sent, not omitted: qwen4-max thinks when the field is missing (+2.5 s on a lookup, 2026-12-07).
    expect(req.body.enable_thinking).toBe(false);
  });

  it("reads a page with the extractor beside search", () => {
    const req = webRequest("read_page", { url: "https://example.com/post", question: "what is the offer?" });
    if ("error" in req) throw new Error(req.error);
    expect(req.body.tools).toEqual([{ type: "web_search" }, { type: "web_extractor" }]);
    expect(req.body.input).toContain("Read this page: https://example.com/post");
    expect(req.body.enable_thinking).toBe(false);
  });

  it("refuses what it cannot look up", () => {
    expect(webRequest("web_search", {})).toEqual({ error: "no question to look up" });
    expect(webRequest("read_page", { url: "not a link" })).toEqual({ error: "that is not a full web link" });
    expect(webRequest("read_page", { url: "file:///etc/hosts" })).toEqual({ error: "only http and https links can be read" });
  });
});

describe("answerOf", () => {
  it("joins the message items' text and ignores the rest", () => {
    expect(answerOf(answered)).toBe("Chicken thighs are €4.49 a kilo this week.\nSources: Lidl offers, lidl.de, 30 Nov 2026");
    expect(answerOf({ output: [{ type: "web_search_call" }] })).toBe("");
    expect(answerOf(null)).toBe("");
  });
});

describe("runWebTool", () => {
  it("posts the request to the Responses endpoint and returns the answer", async () => {
    const fetch = reply(answered);
    const res = await runWebTool("web_search", { question: "chicken thighs Lidl" }, { fetch, apiKey: "k" });
    expect(res).toEqual({ ok: true, answer: expect.stringContaining("€4.49") });
    const [url, init] = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe(RESPONSES_URL);
    expect(JSON.parse(String(init.body)).tools).toEqual([{ type: "web_search" }]);
  });

  it("turns every failure into a sentence the model can say", async () => {
    expect(await runWebTool("web_search", { question: "x" }, { fetch: reply({ error: "busy" }, 429), apiKey: "k" })).toEqual({ ok: false, error: "the web lookup failed (429)" });
    expect(await runWebTool("web_search", { question: "x" }, { fetch: reply({ output: [] }), apiKey: "k" })).toEqual({ ok: false, error: "the web lookup came back empty" });
    const slow = vi.fn(async () => { throw Object.assign(new Error("timed out"), { name: "TimeoutError" }); }) as unknown as typeof fetch;
    expect(await runWebTool("web_search", { question: "x" }, { fetch: slow, apiKey: "k" })).toEqual({ ok: false, error: "the web lookup took too long" });
    expect(await runWebTool("web_search", { question: "x" }, { fetch: reply(answered), apiKey: "" })).toEqual({ ok: false, error: "web lookups are not set up" });
    expect(await runWebTool("read_page", { url: "ftp://x" }, { fetch: reply(answered), apiKey: "k" })).toEqual({ ok: false, error: "only http and https links can be read" });
  });

  it("logs a failed lookup, without the creator's question", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await runWebTool("web_search", { question: "my secret launch plan" }, { fetch: reply({ error: "quota" }, 403), apiKey: "k" });
      expect(warn).toHaveBeenCalledTimes(1);
      const line = String(warn.mock.calls[0]![0]);
      expect(line).toContain("web_search");
      expect(line).toContain("403");
      expect(line).not.toContain("my secret launch plan");
    } finally {
      warn.mockRestore();
    }
  });

  it("gives a lookup well under the chat route's 300 s, even two in a row beside a skill run", () => {
    // Measured lookups take 9 to 20 s; two of them plus a qwen4-max skill run (up to ~80 s) must fit in 300 s.
    expect(WEB_TIMEOUT_MS * MAX_WEB_CALLS + 80_000).toBeLessThanOrEqual(180_000);
  });
});
