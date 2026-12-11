// src/lib/tools/router/flags.ts
/** Part 2 flags (spec §6). Read at request time; unset = today's behaviour. */
export function isChatRouterEnabled(): boolean {
  return process.env.CHAT_ROUTER === "on";
}
export function isChatApifyToolsEnabled(): boolean {
  return process.env.CHAT_APIFY_TOOLS === "on";
}
/**
 * Task 15: a routed question's library search starts beside the router and seeds the chat's first round. Only read
 * with CHAT_ROUTER on (the route checks both). Unset: no search starts and every request is today's.
 */
export function isChatLibraryPrefetchEnabled(): boolean {
  return process.env.CHAT_LIBRARY_PREFETCH === "on";
}
