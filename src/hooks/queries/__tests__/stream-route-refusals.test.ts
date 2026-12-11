// @vitest-environment happy-dom
/**
 * What a route SAYS when it ends a run without a result, and what the creator then reads.
 *
 * Two routes name their reason on the wire and two hooks dropped it:
 *
 *  - Explore ends an empty search in an `error` frame with `cause: "no_results"`. The hook kept
 *    only the message, so the composer's turn (which shows copy by CAUSE, then by skill, and never
 *    a raw message) fell to Explore's "Couldn't reach that source. That's on our side", for a
 *    search that ran fine and found nothing.
 *  - Remix sends a runner failure as `{ error: "resolve_failed" | "decode_failed" | "adapt_failed" }`
 *    and the hook read `data.message`: every one of them became "Remix error", and the field's own
 *    sentence for each code never matched. Its refusal of a link that is not TikTok is a 400 with
 *    a `message`, and the hook read only `error`.
 *
 * The real hooks, the real cause table and the real refusal constant; `fetch` is the only stand-in.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useExploreStream } from '@/hooks/queries/use-explore-stream';
import { useRemixStream } from '@/hooks/queries/use-remix-stream';
import { RUN_FAILURE_SENTINEL, runErrorCopy } from '@/lib/net/run-failure';
import { REMIX_UNSUPPORTED_LINK } from '@/lib/tools/skill-capabilities';

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** The next request answers 200 with these SSE frames, then ends. */
function answerWithFrames(frames: string) {
  global.fetch = vi.fn(async () => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode(frames));
        c.close();
      },
    });
    return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
  }) as typeof fetch;
}

/** The next request is refused with this status and JSON body. */
function refuseWith(status: number, json: unknown) {
  global.fetch = vi.fn(async () => ({ ok: false, status, json: async () => json }) as unknown as Response) as typeof fetch;
}

describe('explore stream: a search that found nothing', () => {
  const EMPTY = 'No standout videos found for “app promo”. Nothing was charged. Try a different search.';

  it('names the cause, so the turn says nothing was found and nothing was charged', async () => {
    answerWithFrames(
      frame('stage', { name: 'Pulling outliers', status: 'active' }) +
        frame('error', { cause: 'no_results', message: EMPTY }),
    );
    const { result } = renderHook(() => useExploreStream());
    await act(async () => {
      await result.current.start({ niche: 'app promo' });
    });

    expect(result.current.error).toBe(RUN_FAILURE_SENTINEL.noResults);
    // What the composer's turn draws for that state (thread-turn.tsx / thread-turn-next.tsx).
    const copy = runErrorCopy(result.current.error, 'explore');
    expect(copy.headline).toBe('No standout videos found.');
    expect(copy.body).toMatch(/nothing was charged/i);
    expect(`${copy.headline} ${copy.body}`).not.toMatch(/reach that source|on our side/i);
  });

  it('an error frame with no cause keeps its own message', async () => {
    answerWithFrames(frame('error', { message: 'Something else broke.' }));
    const { result } = renderHook(() => useExploreStream());
    await act(async () => {
      await result.current.start({ niche: 'app promo' });
    });
    expect(result.current.error).toBe('Something else broke.');
  });
});

describe('remix stream: the error frames the route really sends', () => {
  const run = async () => {
    const { result } = renderHook(() => useRemixStream());
    await act(async () => {
      await result.current.start('https://www.tiktok.com/@a/video/1', 'tiktok');
    });
    return result;
  };

  // route.ts: `send("error", { error: result.error, warnings: result.warnings })`, then `done`.
  it.each(['resolve_failed', 'decode_failed', 'adapt_failed'] as const)(
    'a runner failure { error: "%s" } reaches the creator as that code, not as "Remix error"',
    async (code) => {
      answerWithFrames(
        frame('stage', { name: 'Resolving', status: 'active' }) +
          frame('error', { error: code, warnings: ['a note for the log'] }) +
          frame('done', { count: 0 }),
      );
      const result = await run();
      expect(result.current.error).toBe(code);
    },
  );

  // route.ts, the catch: `send("error", { message: err.message })`.
  it('a thrown route { message } still reads as its message', async () => {
    answerWithFrames(frame('error', { message: 'Remix run failed' }));
    const result = await run();
    expect(result.current.error).toBe('Remix run failed');
  });
});

describe('remix stream: the route refuses before the stream opens', () => {
  const run = async (url: string) => {
    const { result } = renderHook(() => useRemixStream());
    await act(async () => {
      await result.current.start(url, 'tiktok');
    });
    return result;
  };

  it('a link that is not TikTok is named, and the turn reads the route’s own sentence', async () => {
    refuseWith(400, REMIX_UNSUPPORTED_LINK);
    const result = await run('https://www.instagram.com/reel/abc/');

    expect(result.current.error).toBe(RUN_FAILURE_SENTINEL.unsupportedLink);
    // What the composer's turn draws: the refusal's sentence, not "the generation dropped out".
    const copy = runErrorCopy(result.current.error, 'remix');
    expect(`${copy.headline} ${copy.body}`).toContain(REMIX_UNSUPPORTED_LINK.message);
    expect(`${copy.headline} ${copy.body}`).not.toMatch(/stopped before it finished|unsupported_link|maven:/i);
  });

  it('any other refusal that carries a message shows the message, not its code', async () => {
    const message = 'Remix writes for a social feed, so it needs a social audience.';
    refuseWith(400, { error: 'skill_requires_socials_audience', message });
    const result = await run('https://www.tiktok.com/@a/video/1');
    expect(result.current.error).toBe(message);
  });

  it('a refusal with no message keeps its error', async () => {
    refuseWith(400, { error: 'Validation failed' });
    const result = await run('https://www.tiktok.com/@a/video/1');
    expect(result.current.error).toBe('Validation failed');
  });
});
