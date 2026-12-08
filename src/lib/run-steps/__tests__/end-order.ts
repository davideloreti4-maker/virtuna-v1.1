/**
 * end-order.ts — watches the in-memory store (`fake-messages-db`) for the question's run ending, for the
 * routes' route-end tests (live sample D1, 2026-12-08).
 *
 * The client's reopened wait stops at `ended: "done"`, so a `done` that lands before the run's last answer
 * row would lose that row until the chat is opened again. To make such an order visible rather than a
 * race the test might win by luck, every assistant row's insert lands `insertDelayMs` late (a real round
 * trip); each write of a question's run is recorded as it LANDS, with the assistant rows stored by then.
 * Everything else is the store as is.
 */
import type { FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

type Row = Record<string, unknown>;

export interface RunWrite {
  /** The run's `ended` as written (undefined while it runs). */
  ended?: string;
  /** The ids of the assistant rows stored when this write landed, oldest first. */
  answers: string[];
}

export function watchRunEnd(
  client: FakeMessagesDb["client"],
  tables: () => FakeMessagesDb["tables"],
  { insertDelayMs = 15 }: { insertDelayMs?: number } = {},
): { client: FakeMessagesDb["client"]; writes: RunWrite[]; firstDone: () => RunWrite | undefined } {
  const writes: RunWrite[] = [];
  const answers = () => (tables().messages ?? []).filter((r) => r.role === "assistant").map((r) => String(r.id));
  const wrapped: FakeMessagesDb["client"] = {
    ...client,
    from: (table: string) => {
      const target = client.from(table) as Record<string | symbol, unknown>;
      if (table !== "messages") return target;
      let op: "insert" | "update" | null = null;
      let payload: Row | null = null;
      const proxy: Record<string | symbol, unknown> = new Proxy(target, {
        get(t, key) {
          const value = t[key];
          if (typeof value !== "function") return value;
          const call = value as (...a: unknown[]) => unknown;
          if (key === "single" && op === "insert" && payload?.role === "assistant") {
            return async (...args: unknown[]) => {
              await new Promise((r) => setTimeout(r, insertDelayMs));
              return call.apply(t, args);
            };
          }
          if (key === "then" && op === "update") {
            const run = (payload?.body as { run?: { ended?: string } } | undefined)?.run;
            return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
              call.call(
                t,
                (v: unknown) => {
                  if (run) writes.push({ ...(run.ended ? { ended: run.ended } : {}), answers: answers() });
                  return resolve(v);
                },
                reject,
              );
          }
          return (...args: unknown[]) => {
            if (key === "insert" || key === "update") {
              op = key;
              payload = (args[0] as Row | undefined) ?? null;
            }
            const out = call.apply(t, args);
            return out === t ? proxy : out;
          };
        },
      });
      return proxy;
    },
  };
  return { client: wrapped, writes, firstDone: () => writes.find((w) => w.ended === "done") };
}
