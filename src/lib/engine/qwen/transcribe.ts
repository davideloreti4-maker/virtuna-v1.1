/**
 * transcribeAudio — one speech-to-text call on DashScope (the registry's `asr` role, qwen3-asr-flash).
 *
 * Why it exists: the bake's watch model is deaf, and a TikTok post's speech reaches it as TEXT from TikTok's
 * free native subtitles. Instagram publishes none, so an Instagram reel's audio track is transcribed here and the
 * text takes the same slot (spec 2026-12-07 §2-A, owner ruling). Request and response shape measured live
 * 2026-12-07: `input_audio.data` is a public URL that DashScope fetches itself; the transcript is
 * `choices[0].message.content`; `annotations[0].language` names the language; `usage.seconds` is what is billed.
 *
 * Never throws: a transcript is an enrichment, so every failure is null and the reel is watched visually, exactly
 * like a TikTok post with no subtitles.
 */
import { recordCost } from "@/lib/billing/cost-ledger";
import { createLogger } from "@/lib/logger";
import { DASHSCOPE_ENDPOINT } from "./client";
import { roleModel } from "./roles";

const log = createLogger({ module: "engine.qwen.transcribe" });

/** Reels longer than this are not transcribed (the flash ASR model is for short audio). */
export const MAX_ASR_SECONDS = 180;
const ASR_TIMEOUT_MS = 30_000;
const USD_PER_SECOND = 0.000035;

export interface Transcript {
  text: string;
  language: string | null;
  seconds: number | null;
}

export async function transcribeAudio(
  url: string,
  opts: { signal?: AbortSignal } = {},
): Promise<Transcript | null> {
  if (!url.startsWith("https://")) return null;
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) return null;
  const model = roleModel("asr"); // one read: the request, its ledger row and its log name the same model
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASR_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(`${DASHSCOPE_ENDPOINT}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: url } }] }],
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      log.warn("asr failed", { status: res.status });
      return null;
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown; annotations?: Array<{ language?: unknown }> } }>;
      usage?: { seconds?: unknown };
    };
    const rawSeconds = json.usage?.seconds;
    const seconds = typeof rawSeconds === "number" ? rawSeconds : null;
    // A raw fetch, not the metered client: its cost is written to the usage ledger here, for every answered
    // call, an empty transcript included (a silent or music-only reel is still billed its seconds).
    recordCost({ provider: "qwen", model, usd: seconds === null ? 0 : seconds * USD_PER_SECOND, estimated: seconds === null });
    const message = json.choices?.[0]?.message;
    const text = typeof message?.content === "string" ? message.content.trim() : "";
    if (!text) return null;
    const rawLanguage = message?.annotations?.[0]?.language;
    const language = typeof rawLanguage === "string" ? rawLanguage : null;
    log.info("asr ok", { model, seconds, cost_cents: seconds === null ? null : seconds * USD_PER_SECOND * 100 });
    return { text, language, seconds };
  } catch (err) {
    log.warn("asr threw", { error: err instanceof Error ? err.message : String(err) });
    return null;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}
