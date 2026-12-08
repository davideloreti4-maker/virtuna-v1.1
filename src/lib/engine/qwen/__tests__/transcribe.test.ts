/**
 * transcribeAudio — the one DashScope speech-to-text call (spec 2026-12-07 §2-A, owner ruling: Instagram speech
 * reaches the build as text, like TikTok's subtitles). `fetch` is replaced at the DashScope boundary only; the
 * response body is the one measured live on 2026-12-07.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio, MAX_ASR_SECONDS } from "../transcribe";

const AUDIO = "https://scontent-fra3-1.cdninstagram.com/o1/v/t2/f2/m78/DgkqUK1xkF0.m4a?oe=6B18B1F4";
const LIVE_BODY = {
  choices: [{
    message: {
      role: "assistant",
      content: "Hey, hey, stop! Here you go. He kicked my butt.",
      annotations: [{ emotion: "happy", language: "en", type: "audio_info" }],
    },
  }],
  usage: { prompt_tokens: 329, completion_tokens: 22, seconds: 13, total_tokens: 351 },
};

let calls: Array<{ url: string; body: unknown; auth: string | null }> = [];
beforeEach(() => {
  calls = [];
  vi.stubEnv("DASHSCOPE_API_KEY", "sk-test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stubFetch(res: () => Response | Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get("authorization") });
    return res();
  }));
}

describe("transcribeAudio", () => {
  it("sends the audio URL to qwen3-asr-flash and returns the text, language and seconds", async () => {
    stubFetch(() => new Response(JSON.stringify(LIVE_BODY), { status: 200 }));
    const out = await transcribeAudio(AUDIO);
    expect(out).toEqual({ text: "Hey, hey, stop! Here you go. He kicked my butt.", language: "en", seconds: 13 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions");
    expect(calls[0]!.auth).toBe("Bearer sk-test");
    expect(calls[0]!.body).toEqual({
      model: "qwen3-asr-flash",
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: AUDIO } }] }],
      stream: false,
    });
  });

  it("returns null on an HTTP error, an empty transcript, a thrown fetch, or a non-https URL", async () => {
    stubFetch(() => new Response("{}", { status: 400 }));
    expect(await transcribeAudio(AUDIO)).toBeNull();
    stubFetch(() => new Response(JSON.stringify({ choices: [{ message: { content: "  " } }] }), { status: 200 }));
    expect(await transcribeAudio(AUDIO)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("socket hang up"); }));
    expect(await transcribeAudio(AUDIO)).toBeNull();
    calls = [];
    stubFetch(() => new Response(JSON.stringify(LIVE_BODY), { status: 200 }));
    expect(await transcribeAudio("http://example.com/a.m4a")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("caps reels at three minutes", () => {
    expect(MAX_ASR_SECONDS).toBe(180);
  });
});
