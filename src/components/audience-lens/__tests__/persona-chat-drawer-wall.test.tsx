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
