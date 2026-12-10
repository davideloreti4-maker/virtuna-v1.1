/**
 * Qwen provider self-test: verifies connectivity + JSON output for each slot.
 * Run: npx tsx scripts/qwen-self-test.ts
 */
import { config } from "dotenv";
import { resolve } from "path";
config({ path: resolve(__dirname, "../.env.local") });

import OpenAI from "openai";

import { roleModel } from "../src/lib/engine/qwen/roles";

const ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
const API_KEY  = process.env.DASHSCOPE_API_KEY;

if (!API_KEY) {
  console.error("DASHSCOPE_API_KEY not set in .env.local");
  process.exit(1);
}

const ai = new OpenAI({ apiKey: API_KEY, baseURL: ENDPOINT });

// Models come from the registry by role; QWEN_ROLE_<ROLE> overrides one (allowed models only).
const SLOTS = [
  { name: "omni",        model: roleModel("omni.video") },
  { name: "reasoning",   model: roleModel("chat.fallback") },
  { name: "utility",     model: roleModel("utility") },
];

async function testSlot(name: string, model: string): Promise<boolean> {
  process.stdout.write(`  ${name} (${model}) ... `);
  try {
    const completion = await ai.chat.completions.create({
      model,
      messages: [{ role: "user", content: 'Return valid JSON: {"ok": true} and nothing else.' }],
      response_format: { type: "json_object" },
      extra_body: { enable_thinking: false },
    });
    const raw    = completion.choices[0]?.message?.content ?? "";
    const parsed = JSON.parse(raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim());
    if (parsed.ok === true) {
      console.log(`PASS (reported model: ${completion.model})`);
      return true;
    }
    console.log(`FAIL — unexpected response: ${JSON.stringify(parsed)}`);
    return false;
  } catch (err) {
    console.log(`FAIL — ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

(async () => {
  console.log("\nQwen DashScope self-test\n");
  let passed = 0;
  for (const { name, model } of SLOTS) {
    const ok = await testSlot(name, model);
    if (ok) passed++;
  }
  console.log(`\n${passed}/${SLOTS.length} slots passed`);
  process.exit(passed === SLOTS.length ? 0 : 1);
})();
