/** @vitest-environment happy-dom */
/**
 * The persona drawer's two refusals before a stream starts, each with nothing saved: the weekly dollar meter's 402
 * raises the ONE wall, a dead session's 401 raises the ONE session dialog. Either way the dialog is the UI: no error
 * line or Retry under it, and the refused question leaves the drawer (it was never stored) and goes back into the
 * composer. Faked: `fetch` only.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SESSION_EXPIRED_EVENT } from '@/lib/auth/session-expired';
import { CREDIT_WALL_EVENT } from '@/lib/billing/credit-wall';
import { PersonaChatDrawer } from '../PersonaChatDrawer';

afterEach(cleanup);

const REFUSAL = {
  error: 'credit_quota_exceeded',
  message: "You've used this week's usage. It resets on Monday.",
  tier: 'starter',
  inTrial: false,
  reason: 'allowance',
  percentUsed: 100,
  resetsAt: '2026-12-14T00:00:00.000Z',
};

/**
 * Opens the drawer on Dev, with the chat POST answered `status` + `body` (the rehydration GET finds no turns), sends
 * a question and waits for the send to settle: the composer holds the question again (it is cleared as the send
 * starts). Returns every `event` the window saw, in order.
 */
async function refusedSend(status: number, body: unknown, event: string): Promise<unknown[]> {
  // Radix's sheet notes, once per mount, that the drawer has no description. Nothing else may warn.
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const seen: unknown[] = [];
  const onEvent = (e: Event) => seen.push((e as CustomEvent).detail ?? null);
  window.addEventListener(event, onEvent);
  global.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'POST'
      ? new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
      : new Response(JSON.stringify({ turns: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
  ) as typeof fetch;

  render(<PersonaChatDrawer target={{ archetype: 'high_engager', name: 'Dev' }} onClose={() => {}} />);
  const composer = screen.getByPlaceholderText('Ask Dev…') as HTMLTextAreaElement;
  fireEvent.change(composer, { target: { value: 'why would you stop?' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  });
  await waitFor(() => expect(composer.value).toBe('why would you stop?'));
  window.removeEventListener(event, onEvent);
  const warnings = warn.mock.calls.map((c) => String(c[0]));
  warn.mockRestore();
  for (const line of warnings) expect(line).toContain('Missing `Description`');
  return seen;
}

/** The dialog is the UI: no error line, no Retry, and the optimistic user turn is gone (the empty prompt is back). */
function expectNothingDrawnUnderTheDialog(): void {
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Retry →' })).toBeNull();
  expect(screen.getByText('You\'re meeting Dev — ask what makes them stop, scroll, or share.')).toBeTruthy();
}

describe('PersonaChatDrawer — a turn refused before its stream starts', () => {
  it('402 (the usd meter): raises the wall, draws no error line, puts the question back in the composer', async () => {
    expect(await refusedSend(402, REFUSAL, CREDIT_WALL_EVENT)).toEqual([REFUSAL]);
    expectNothingDrawnUnderTheDialog();
  });

  it('401 (a dead session): raises the session dialog, draws no error line, puts the question back in the composer', async () => {
    expect(await refusedSend(401, { error: 'Unauthorized' }, SESSION_EXPIRED_EVENT)).toHaveLength(1);
    expectNothingDrawnUnderTheDialog();
  });
});

describe('PersonaChatDrawer — a Retry refused by the usd meter (402)', () => {
  /**
   * Opens the drawer on Dev and sends a question the chat route fails (a 500): the question stays as an unanswered
   * turn, with the error line and its Retry. The next POST (the Retry's) is answered with the 402.
   */
  async function failedFirstAttempt() {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let posts = 0;
    global.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'POST') {
        return new Response(JSON.stringify({ turns: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      posts += 1;
      return posts === 1
        ? new Response(JSON.stringify({ error: 'boom' }), { status: 500 })
        : new Response(JSON.stringify(REFUSAL), { status: 402, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    render(<PersonaChatDrawer target={{ archetype: 'high_engager', name: 'Dev' }} onClose={() => {}} />);
    // The rehydration's (empty) answer lands first: landing after the send, it would replace the turns it drew.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const composer = screen.getByPlaceholderText('Ask Dev…') as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: 'why would you stop?' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    const retry = await screen.findByRole('button', { name: 'Retry →' });
    expect(screen.getByText('why would you stop?')).toBeTruthy();
    expect(composer.value).toBe('');
    // Radix's sheet notes, once per mount, that the drawer has no description. Nothing else may warn.
    const restoreWarn = () => {
      const warnings = warn.mock.calls.map((c) => String(c[0]));
      warn.mockRestore();
      for (const line of warnings) expect(line).toContain('Missing `Description`');
    };
    return { composer, retry, posts: () => posts, restoreWarn };
  }

  it('the failed turn leaves the drawer and its question goes back into the composer; no error line, no Retry', async () => {
    const { composer, retry, posts, restoreWarn } = await failedFirstAttempt();
    const walls: unknown[] = [];
    const onWall = (e: Event) => walls.push((e as CustomEvent).detail);
    window.addEventListener(CREDIT_WALL_EVENT, onWall);
    await act(async () => {
      fireEvent.click(retry);
    });
    await waitFor(() => expect(composer.value).toBe('why would you stop?'));
    window.removeEventListener(CREDIT_WALL_EVENT, onWall);
    restoreWarn();

    expect(posts()).toBe(2);
    expect(walls).toEqual([REFUSAL]);
    // The transcript holds no turn for it: the empty prompt is back, and the question is in the composer alone.
    expectNothingDrawnUnderTheDialog();
    expect(screen.getAllByText('why would you stop?')).toEqual([composer]);
  });

  it('something typed in the composer before the Retry stays there; the failed turn still leaves', async () => {
    const { composer, retry, restoreWarn } = await failedFirstAttempt();
    fireEvent.change(composer, { target: { value: 'and what about the hook?' } });
    await act(async () => {
      fireEvent.click(retry);
    });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await waitFor(() => expect(screen.queryByText("Dev is thinking…")).toBeNull());
    restoreWarn();

    expect(composer.value).toBe('and what about the hook?');
    expect(screen.queryByText('why would you stop?')).toBeNull();
    expectNothingDrawnUnderTheDialog();
  });
});
