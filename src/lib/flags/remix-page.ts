/**
 * REMIX_PAGE_ENABLED — the switch for the remix page (`/remix/[blueprintId]`) and, later, the chat's pointer card
 * to it (remix page spec 2026-12-11 §1; plan, global constraints).
 *
 * OFF by default: the route answers not found and the chat keeps today's remix card. Set
 * `NEXT_PUBLIC_REMIX_PAGE=true` (env only, like `NEXT_PUBLIC_NEW_LOOK`); the page also needs the new look on.
 */
export const REMIX_PAGE_ENABLED = process.env.NEXT_PUBLIC_REMIX_PAGE === "true";
