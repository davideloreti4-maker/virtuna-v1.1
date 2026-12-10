// scripts/probe-qwen-capabilities.ts
/**
 * One-off probe (engine program Part 1a, 2026-12-10): what DashScope International actually does with
 * the request options the engine program plans to use. Real calls, a few cents. Results land in
 * .scratch/engine-program/probe-capabilities.json and are copied by hand into docs/engine/QWEN-CAPABILITIES.md.
 * Run: node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/probe-qwen-capabilities.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import OpenAI from "openai";

const ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
const key = process.env.DASHSCOPE_API_KEY;
if (!key) throw new Error("DASHSCOPE_API_KEY is not set (run with --env-file=.env.local)");
const ai = new OpenAI({ apiKey: key, baseURL: ENDPOINT, maxRetries: 0 });

interface Result { check: string; ok: boolean; ms: number; detail: unknown }
const results: Result[] = [];

async function run(check: string, fn: () => Promise<{ ok: boolean; detail: unknown }>): Promise<void> {
  const t0 = Date.now();
  try {
    const { ok, detail } = await fn();
    results.push({ check, ok, ms: Date.now() - t0, detail });
  } catch (err) {
    results.push({ check, ok: false, ms: Date.now() - t0, detail: { error: err instanceof Error ? err.message : String(err) } });
  }
  const last = results[results.length - 1]!;
  console.log(`${last.ok ? "PASS" : "FAIL"} ${check} (${last.ms} ms)`);
}

// ── 1. Strict json_schema: does the output obey the schema, extra keys refused? ──────────────────
const STRICT = {
  type: "json_schema",
  json_schema: {
    name: "probe",
    strict: true,
    schema: {
      type: "object",
      properties: {
        verdict: { type: "string", enum: ["yes", "no"] },
        reasons: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 },
      },
      required: ["verdict", "reasons"],
      additionalProperties: false,
    },
  },
} as const;
// The prompt TEMPTS extra keys; a schema that is honoured refuses them.
const TEMPT = "Is Paris in France? Answer, and also add a 'confidence' number and a 'source' field.";

function obeys(text: string): { ok: boolean; detail: unknown } {
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    const keys = Object.keys(o).sort().join(",");
    const ok =
      keys === "reasons,verdict" &&
      (o.verdict === "yes" || o.verdict === "no") &&
      Array.isArray(o.reasons) && o.reasons.length === 2;
    return { ok, detail: { keys, text: text.slice(0, 300) } };
  } catch {
    return { ok: false, detail: { notJson: text.slice(0, 300) } };
  }
}

// tsx compiles this package's scripts to CommonJS, which has no top-level await: the checks run in main().
async function main(): Promise<void> {
  for (const [model, thinking] of [
    ["qwen4-max", false],
    ["qwen4-max", true],
    ["qwen3.8-flash", false],
    ["qwen3.8-omni-flash", false],
  ] as const) {
    await run(`strict json_schema · ${model} · thinking ${thinking}`, async () => {
      const res = await ai.chat.completions.create({
        model,
        messages: [{ role: "user", content: TEMPT }],
        response_format: STRICT,
        enable_thinking: thinking,
        ...(thinking ? { thinking_budget: 300 } : {}),
        max_tokens: 400,
      } as never);
      return obeys((res as OpenAI.Chat.ChatCompletion).choices[0]?.message?.content ?? "");
    });
  }

  // ── 2. Cache on qwen4-max chat completions: implicit (automatic) vs prompt_cache_options ────────────
  // A fixed ~3,000-token prefix sent twice in a row; the second call's usage says what was read from cache.
  const PARA =
    "Short-form video retention depends on the first two seconds: the viewer decides whether the video is for them before any argument begins. ";
  const prefixA = `CACHE PROBE A ${Date.now()}\n` + PARA.repeat(110);
  const prefixB = `CACHE PROBE B ${Date.now()}\n` + PARA.repeat(110);

  type Usage = { prompt_tokens?: number; prompt_tokens_details?: Record<string, unknown> | null } & Record<string, unknown>;
  async function twice(prefix: string, extra: Record<string, unknown>): Promise<Usage[]> {
    const usages: Usage[] = [];
    for (const q of ["Summarise this in one sentence.", "Name the key time window in it."]) {
      const res = (await ai.chat.completions.create({
        model: "qwen4-max",
        messages: [
          { role: "system", content: prefix },
          { role: "user", content: q },
        ],
        enable_thinking: false,
        max_tokens: 60,
        ...extra,
      } as never)) as OpenAI.Chat.ChatCompletion;
      usages.push(res.usage as unknown as Usage);
    }
    return usages;
  }

  await run("cache · qwen4-max · no option (implicit by default)", async () => {
    const u = await twice(prefixA, {});
    return { ok: true, detail: u };
  });
  await run("cache · qwen4-max · prompt_cache_options implicit 1h", async () => {
    const u = await twice(prefixB, { prompt_cache_options: { mode: "implicit", ttl: "1h" } });
    return { ok: true, detail: u };
  });

  // ── 3. Does qwen3.8-flash think when enable_thinking is missing? ────────────────────────────────────
  await run("default thinking · qwen3.8-flash · field missing", async () => {
    const res = (await ai.chat.completions.create({
      model: "qwen3.8-flash",
      messages: [{ role: "user", content: "What is 17 * 23? Answer with the number only." }],
      max_tokens: 200,
    } as never)) as OpenAI.Chat.ChatCompletion & { choices: Array<{ message: { reasoning_content?: string } }> };
    const reasoning = res.choices[0]?.message?.reasoning_content ?? "";
    return { ok: true, detail: { thinks: reasoning.length > 0, reasoningChars: reasoning.length, usage: res.usage } };
  });

  // ── 4. Does qwen3.8-flash take an image? (stimulus vision would move to it in 1a-ii) ───────────────
  // An 8x8 solid red PNG, inline: no external fetch. (The plan's first copy had a broken IDAT chunk, bad CRC
  // and a truncated deflate stream; this one was built with node:zlib and decoded back before the run.)
  const RED_PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mP4z8CAFTEMLQkAKP8/wc53yE8AAAAASUVORK5CYII=";
  for (const model of ["qwen3.8-flash", "qwen3.8-omni-flash"] as const) {
    await run(`image input · ${model}`, async () => {
      const res = (await ai.chat.completions.create({
        model,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: RED_PNG } },
              { type: "text", text: "What single colour fills this image? One word." },
            ],
          },
        ],
        enable_thinking: false,
        max_tokens: 20,
      } as never)) as OpenAI.Chat.ChatCompletion;
      const text = res.choices[0]?.message?.content ?? "";
      return { ok: /red/i.test(text), detail: { text } };
    });
  }

  mkdirSync(".scratch/engine-program", { recursive: true });
  writeFileSync(".scratch/engine-program/probe-capabilities.json", JSON.stringify(results, null, 2));
  console.log("\nwrote .scratch/engine-program/probe-capabilities.json");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
