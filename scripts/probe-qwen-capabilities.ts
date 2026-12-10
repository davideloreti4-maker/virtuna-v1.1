// scripts/probe-qwen-capabilities.ts
/**
 * One-off probe (engine program Part 1a, 2026-12-10): what DashScope International actually does with
 * the request options the engine program plans to use. Real calls, a few cents. Results land in
 * .scratch/engine-program/probe-capabilities.json and are copied by hand into docs/engine/QWEN-CAPABILITIES.md.
 * Run: node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/probe-qwen-capabilities.ts
 * Add `--only=schema|cache|thinking|image` to run one group; its results go to probe-capabilities-<group>.json,
 * so the full run's file is kept.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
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

/** A size×size solid red PNG (8-bit RGB, no filter): signature, IHDR, one deflated IDAT, IEND. */
function solidRedPng(size: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])));
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, crc]);
  };
  const ihdr = Buffer.alloc(13); // width, height, bit depth 8, colour type 2 (RGB), compression, filter, interlace 0
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([255, 0, 0]))]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function schemaChecks(): Promise<void> {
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
}

async function cacheChecks(): Promise<void> {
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
}

async function thinkingCheck(): Promise<void> {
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
}

async function imageChecks(): Promise<void> {
  // ── 4. Does qwen3.8-flash take an image? (stimulus vision would move to it in 1a-ii) ───────────────
  // A solid red PNG, built here: no external fetch. The 2026-12-10 first run sent an 8x8 PNG, which DashScope
  // refused ("height:8 or width:8 must be larger than 10"); 32x32 clears that minimum.
  const RED_PNG = `data:image/png;base64,${solidRedPng(32).toString("base64")}`;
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
}

const GROUPS = { schema: schemaChecks, cache: cacheChecks, thinking: thinkingCheck, image: imageChecks } as const;
type Group = keyof typeof GROUPS;
const only = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
if (only !== undefined && !Object.hasOwn(GROUPS, only)) throw new Error(`--only must be one of ${Object.keys(GROUPS).join(", ")}`);

// tsx compiles this package's scripts to CommonJS, which has no top-level await: the checks run in main().
async function main(): Promise<void> {
  const groups = only ? [only as Group] : (Object.keys(GROUPS) as Group[]);
  for (const g of groups) await GROUPS[g]();

  const out = `.scratch/engine-program/probe-capabilities${only ? `-${only}` : ""}.json`;
  mkdirSync(".scratch/engine-program", { recursive: true });
  writeFileSync(out, JSON.stringify(results, null, 2));
  console.log(`\nwrote ${out}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
