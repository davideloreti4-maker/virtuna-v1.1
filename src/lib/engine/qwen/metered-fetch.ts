/**
 * THE METERING FETCH — handed to every DashScope client as the OpenAI SDK's `fetch` option, so every
 * chat-completions call is metered however its caller uses the SDK.
 *
 * JSON response: `usage` is read off a clone; the caller's response is untouched.
 * Streamed response: until 2026-12-08 no call in the repo asked a stream for usage, so ten streaming
 * call sites reported nothing. This adds `stream_options.include_usage` and reads the LAST usage seen
 * in the SSE events. The extra usage-only chunk it causes (`choices: []`, or no `choices` key at all) is
 * REMOVED from what the caller sees when we added the flag, so code reading `chunk.choices[0]` never
 * meets an empty chunk.
 * A stream that ends, fails or is cancelled without a usage event still reports once, with no usage
 * (the ledger writes it `estimated`).
 *
 * Embeddings (`/embeddings`, grounding/embedder.ts): one JSON reply; its input tokens are read off a
 * clone and reported with zero output tokens, under the request's model.
 *
 * A refused call (non-2xx) is not billed by the provider and reports nothing. A 400 to a stream we
 * added `include_usage` to is sent again once without it (fail open), and reported without usage.
 */
import type { QwenUsage } from "./cost";

export type UsageSink = (model: string, usage: QwenUsage | undefined) => void;

export interface MeteredFetchOptions {
  base?: typeof fetch;
  onUsage: UsageSink;
}

const EVENT_END = /\r?\n\r?\n/;

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

/** A sink must never break the call it meters. */
function safely(onUsage: UsageSink): UsageSink {
  return (model, usage) => {
    try {
      onUsage(model, usage);
    } catch {
      /* metering is best-effort */
    }
  };
}

export function meterSseStream(
  source: ReadableStream<Uint8Array>,
  { strip, onDone }: { strip: boolean; onDone: (usage: QwenUsage | undefined) => void },
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  let usage: QwenUsage | undefined;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    onDone(usage);
  };

  /** The event to pass on, or null to drop it. Reads usage off any event that carries it. */
  const pass = (event: string): string | null => {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") return event;
    // `null` is valid JSON (`data: null`): it is passed on as it came.
    type SseEvent = { usage?: QwenUsage | null; choices?: unknown } | null;
    let parsed: SseEvent;
    try {
      parsed = JSON.parse(data) as SseEvent;
    } catch {
      return event;
    }
    if (parsed?.usage) usage = parsed.usage;
    // A usage chunk with no choices to read: `choices: []`, or no `choices` key at all.
    if (strip && parsed?.usage && (!Array.isArray(parsed.choices) || parsed.choices.length === 0)) return null;
    return event;
  };

  return new ReadableStream<Uint8Array>({
    // Loops until it has something to hand on: a pull that enqueues nothing is not called again.
    async pull(controller) {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            const rest = buffer ? pass(buffer) : null;
            buffer = "";
            if (rest) controller.enqueue(encoder.encode(rest));
            finish();
            controller.close();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          let out = "";
          for (let m = EVENT_END.exec(buffer); m; m = EVENT_END.exec(buffer)) {
            const event = buffer.slice(0, m.index);
            buffer = buffer.slice(m.index + m[0].length);
            const kept = pass(event);
            if (kept !== null) out += `${kept}\n\n`;
          }
          if (out) {
            controller.enqueue(encoder.encode(out));
            return;
          }
        }
      } catch (err) {
        finish();
        throw err;
      }
    },
    async cancel(reason) {
      finish();
      await reader.cancel(reason);
    },
  });
}

export function meteredFetch({ base = fetch, onUsage }: MeteredFetchOptions): typeof fetch {
  const sink = safely(onUsage);

  const embeddings = async (input: Parameters<typeof fetch>[0], init: RequestInit, body: string) => {
    let model: string;
    try {
      const requested = (JSON.parse(body) as { model?: unknown } | null)?.model;
      model = typeof requested === "string" ? requested : "unknown";
    } catch {
      return base(input, init);
    }
    const res = await base(input, init);
    if (!res.ok) return res;
    res
      .clone()
      .json()
      .then(
        (json: { usage?: { prompt_tokens?: number | null } | null }) =>
          sink(model, json?.usage ? { prompt_tokens: json.usage.prompt_tokens, completion_tokens: 0 } : undefined),
        () => sink(model, undefined),
      );
    return res;
  };

  return async (input, init) => {
    if (urlOf(input).endsWith("/embeddings") && typeof init?.body === "string") {
      return embeddings(input, init, init.body);
    }
    if (!urlOf(input).endsWith("/chat/completions") || typeof init?.body !== "string") return base(input, init);

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      return base(input, init);
    }
    const model = typeof body.model === "string" ? body.model : "unknown";
    const streaming = body.stream === true;
    const options = (body.stream_options ?? {}) as Record<string, unknown>;
    const injected = streaming && options.include_usage !== true;
    const sent = injected
      ? { ...init, body: JSON.stringify({ ...body, stream_options: { ...options, include_usage: true } }) }
      : init;

    const res = await base(input, sent);
    if (injected && res.status === 400) {
      // FAIL OPEN: a model that refuses the option we added must not fail the caller's call. Sent
      // again exactly as the caller wrote it, once; that call reports no usage (an estimated row).
      void res.body?.cancel().catch(() => {});
      const retried = await base(input, init);
      if (retried.ok) sink(model, undefined);
      return retried;
    }
    if (!res.ok) return res;

    if (!streaming) {
      // Priced under the REQUEST's model, as streams are: a reply may name a dated snapshot, which the
      // rate table does not know (it would fall back, and lose the omni audio rate).
      res
        .clone()
        .json()
        .then(
          (json: { usage?: QwenUsage }) => sink(model, json?.usage ?? undefined),
          () => sink(model, undefined),
        );
      return res;
    }

    if (!res.body) {
      sink(model, undefined);
      return res;
    }
    const headers = new Headers(res.headers);
    headers.delete("content-length"); // the body may shrink by the stripped chunk
    return new Response(meterSseStream(res.body, { strip: injected, onDone: (usage) => sink(model, usage) }), {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  };
}
