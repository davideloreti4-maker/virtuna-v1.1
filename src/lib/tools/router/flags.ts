// src/lib/tools/router/flags.ts
/** Part 2 flags (spec §6). Read at request time; unset = today's behaviour. */
export function isChatRouterEnabled(): boolean {
  return process.env.CHAT_ROUTER === "on";
}
export function isChatApifyToolsEnabled(): boolean {
  return process.env.CHAT_APIFY_TOOLS === "on";
}
