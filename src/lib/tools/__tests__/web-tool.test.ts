/**
 * web-tool.test.ts — the chat's web tools. The Responses endpoint is the one I/O boundary, so it is the only
 * thing replaced (a fake `fetch`); the request building, the answer reading and every failure path are the
 * real code. A live call is in the PR's check, not here.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { _setCostWriterForTest, type CostRow } from "@/lib/billing/cost-ledger";
import { usageToUsd } from "@/lib/engine/qwen/cost";
import { roleModel } from "@/lib/engine/qwen/roles";
import { MAX_WEB_CALLS, RESPONSES_URL, WEB_TIMEOUT_MS, answerOf, citedSourcesOf, runWebTool, sourcesOf, webRequest } from "../web-tool";
import { WEB_SEARCH_REPLY } from "./fixtures/web-search-reply";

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
    expect(res).toEqual({ ok: true, answer: expect.stringContaining("€4.49"), sources: [] });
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

  // Prod 2026-12-11: a lookup sat out the old 45 s ceiling. 25 s covers the measured 9 to 20 s with margin.
  it("waits 25 s at most: the fetch's signal is a 25 s timeout", async () => {
    expect(WEB_TIMEOUT_MS).toBe(25_000);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    try {
      const fetch = reply(answered);
      await runWebTool("web_search", { question: "x" }, { fetch, apiKey: "k" });
      expect(timeout).toHaveBeenCalledWith(25_000);
      const [, init] = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
      expect(init.signal).toBe(timeout.mock.results[0]!.value);
    } finally {
      timeout.mockRestore();
    }
  });
});

describe("runWebTool usage ledger", () => {
  /** The usage ledger's database is the other I/O boundary: an in-memory writer collects its rows. */
  const ledgerRows = (): CostRow[] => {
    const rows: CostRow[] = [];
    _setCostWriterForTest({ insert: async (row) => void rows.push(row), markDelivered: async () => {} });
    return rows;
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  // Back to the shared setup's no-op writer (src/test/setup.ts), not the real database one.
  afterEach(() => _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} }));

  it("writes the reply's reported tokens for the writing model, and returns the same answer", async () => {
    const rows = ledgerRows();
    const res = await runWebTool("web_search", { question: "chicken thighs Lidl" }, { fetch: reply({ ...answered, usage: { input_tokens: 1000, output_tokens: 200, total_tokens: 1200 } }), apiKey: "k" });
    expect(res).toEqual({ ok: true, answer: expect.stringContaining("€4.49"), sources: [] });
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ provider: "qwen", model: roleModel("web"), input_tokens: 1000, output_tokens: 200, estimated: false });
  });

  it("writes the Responses usage's cached input tokens as the row's cached tokens", async () => {
    const rows = ledgerRows();
    const usage = { input_tokens: 3000, output_tokens: 100, input_tokens_details: { cached_tokens: 2560 } };
    await runWebTool("web_search", { question: "chicken thighs Lidl" }, { fetch: reply({ ...answered, usage }), apiKey: "k" });
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ model: roleModel("web"), input_tokens: 3000, output_tokens: 100, cached_input_tokens: 2560, estimated: false });
    // The row's dollars are usageToUsd's for the same usage in chat-completions terms.
    const cost = usageToUsd(roleModel("web"), { prompt_tokens: 3000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 2560 } });
    expect(cost.cachedInputTokens).toBe(2560);
    expect(rows[0]!.usd).toBeCloseTo(cost.usd, 5);
  });

  it("writes zero cached tokens when the Responses usage reports none", async () => {
    const rows = ledgerRows();
    await runWebTool("web_search", { question: "x" }, { fetch: reply({ ...answered, usage: { input_tokens: 1000, output_tokens: 200 } }), apiKey: "k" });
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ input_tokens: 1000, cached_input_tokens: 0 });
  });

  it("writes a reply with no usage, or a usage it cannot read, as estimated", async () => {
    const rows = ledgerRows();
    const res = await runWebTool("web_search", { question: "chicken thighs Lidl" }, { fetch: reply(answered), apiKey: "k" });
    expect(res).toEqual({ ok: true, answer: expect.stringContaining("€4.49"), sources: [] });
    await runWebTool("web_search", { question: "x" }, { fetch: reply({ ...answered, usage: { input_tokens: "1000", output_tokens: 200 } }), apiKey: "k" });
    await vi.waitFor(() => expect(rows).toHaveLength(2));
    expect(rows.map((r) => [r.model, r.estimated])).toEqual([[roleModel("web"), true], [roleModel("web"), true]]);
  });

  it("writes a billed reply that carried no answer, and returns the same failure", async () => {
    const rows = ledgerRows();
    const res = await runWebTool("web_search", { question: "x" }, { fetch: reply({ output: [], usage: { input_tokens: 900, output_tokens: 0 } }), apiKey: "k" });
    expect(res).toEqual({ ok: false, error: "the web lookup came back empty" });
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ model: roleModel("web"), input_tokens: 900, output_tokens: 0, estimated: false });
  });

  it("writes nothing for a refused call or a thrown fetch", async () => {
    const rows = ledgerRows();
    expect(await runWebTool("web_search", { question: "x" }, { fetch: reply({ error: "busy" }, 500), apiKey: "k" })).toEqual({ ok: false, error: "the web lookup failed (500)" });
    const down = vi.fn(async () => { throw new Error("socket hang up"); }) as unknown as typeof fetch;
    expect(await runWebTool("web_search", { question: "x" }, { fetch: down, apiKey: "k" })).toEqual({ ok: false, error: "the web lookup failed" });
    await settle();
    expect(rows).toEqual([]);
  });
});

describe("citedSourcesOf", () => {
  it("reads each link on the Sources lines, with the words before it as its title", () => {
    expect(citedSourcesOf(answerOf(WEB_SEARCH_REPLY))).toEqual([
      { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" },
    ]);
  });
  it("reads markdown links and numbered lines", () => {
    const answer = "Yes.\n\n**Sources:**\n1. [Seller fees](https://seller.tiktok.com/fees).\n2. https://a.com/b";
    expect(citedSourcesOf(answer)).toEqual([{ url: "https://seller.tiktok.com/fees", title: "Seller fees" }, { url: "https://a.com/b" }]);
  });
  it("with no Sources line, reads links anywhere in the answer", () => {
    expect(citedSourcesOf("See https://a.com/x, it says so.")).toEqual([{ url: "https://a.com/x", title: "See" }]);
  });
});

/** A copy of the measured reply with its answer text rewritten. */
const withAnswer = (edit: (text: string) => string) => {
  const reply = structuredClone(WEB_SEARCH_REPLY);
  const part = (reply.output[2] as unknown as { content: { text: string }[] }).content[0]!;
  part.text = edit(part.text);
  return reply;
};

describe("sourcesOf", () => {
  it("keeps a link the answer cites AND the search returned, as the search returned it", () => {
    expect(sourcesOf(WEB_SEARCH_REPLY)).toEqual([
      { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" },
    ]);
  });
  it("drops a cited link the search never returned: an invented link never shows", () => {
    const reply = withAnswer((t) => `${t}\n- Made up, https://invented.example/page`);
    expect(sourcesOf(reply).map((s) => s.url)).not.toContain("https://invented.example/page");
  });
  it("matches across a tracking parameter, a trailing slash and www.", () => {
    const reply = withAnswer(() => "x\n\nSources:\n- Obsbot, https://obsbot.com/blog/tiktok/how-to-make-a-tiktok-longer/");
    expect(sourcesOf(reply)).toEqual([
      { url: "https://www.obsbot.com/blog/tiktok/how-to-make-a-tiktok-longer?srsltid=AY6E9621ROz", title: "Obsbot" },
    ]);
  });
  it("counts the page the creator gave as returned (a page read)", () => {
    const reply = { output: [{ type: "message", content: [{ text: "It says 60 minutes.\n\nSources:\n- Camera tools, https://support.tiktok.com/en/camera" }] }] };
    expect(sourcesOf(reply, "https://support.tiktok.com/en/camera")).toEqual([{ url: "https://support.tiktok.com/en/camera", title: "Camera tools" }]);
    expect(sourcesOf(reply)).toEqual([]);
  });
  it("keeps each page once and at most five", () => {
    const urls = ["a", "b", "c", "d", "e", "f"].map((h) => `https://${h}.com/p`);
    const reply = {
      output: [
        { type: "web_search_call", action: { sources: urls.map((url) => ({ type: "url", url })) } },
        { type: "message", content: [{ text: `x\n\nSources:\n${[...urls, urls[0]].map((u) => `- ${u}`).join("\n")}` }] },
      ],
    };
    expect(sourcesOf(reply).map((s) => s.url)).toEqual(urls.slice(0, 5));
  });
  it("is empty for a reply with no output", () => {
    expect(sourcesOf(null)).toEqual([]);
  });
  it("skips a returned link over 2048 characters, cited or not, and keeps a shorter cited one", () => {
    const long = `https://shop.example.com/p?q=${"x".repeat(2049 - "https://shop.example.com/p?q=".length)}`;
    expect(long).toHaveLength(2049);
    const reply = {
      output: [
        { type: "web_search_call", action: { sources: [{ type: "url", url: long }, { type: "url", url: "https://shop.example.com/price" }] } },
        { type: "message", content: [{ text: `It is 9 euros.\n\nSources:\n- Shop, ${long}\n- Price list, https://shop.example.com/price` }] },
      ],
    };
    expect(sourcesOf(reply)).toEqual([{ url: "https://shop.example.com/price", title: "Price list" }]);
  });
});

describe("runWebTool sources", () => {
  it("returns the reply's sources beside its answer", async () => {
    const res = await runWebTool("web_search", { question: "TikTok max upload" }, { fetch: reply(WEB_SEARCH_REPLY), apiKey: "k" });
    expect(res).toEqual({
      ok: true,
      answer: expect.stringContaining("60 minutes"),
      sources: [{ url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" }],
    });
  });
});

describe("sourcesOf keeps the query (owner ruling 2026-12-07)", () => {
  const video = (v: string) => `https://www.youtube.com/watch?v=${v}`;
  /** A search that returned videos AAA and BBB, and an answer citing `cited`. */
  const videos = (cited: string[]) => ({
    output: [
      { type: "web_search_call", action: { sources: ["AAA", "BBB"].map((v) => ({ type: "url", url: video(v) })) } },
      { type: "message", content: [{ text: `x\n\nSources:\n${cited.map((v) => `- Video ${v}, ${video(v)}`).join("\n")}` }] },
    ],
  });
  it("shows the video the answer cites, never another returned one on the same page", () => {
    expect(sourcesOf(videos(["BBB"]))).toEqual([{ url: video("BBB"), title: "Video BBB" }]);
  });
  it("drops a cited video the search never returned, even beside a returned one on the same page", () => {
    expect(sourcesOf(videos(["CCC"]))).toEqual([]);
  });
  it("keeps two cited videos on the same page as two sources", () => {
    expect(sourcesOf(videos(["AAA", "BBB"]))).toEqual([
      { url: video("AAA"), title: "Video AAA" },
      { url: video("BBB"), title: "Video BBB" },
    ]);
  });
});
