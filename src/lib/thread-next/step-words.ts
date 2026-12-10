/**
 * step-words.ts — what the live line says while the chat works (spec 2026-12-07-chat-step-progress §4.3,
 * owner rulings 2026-12-07: specific words). Input claims only: what it is looking at, never what it found.
 * No counts, no durations.
 *
 * Pure: no React.
 */

import type { ActiveStep } from "@/lib/tools/chat-steps";

const BARE: Readonly<Record<ActiveStep["kind"], string>> = {
  library: "Looking through proven videos",
  web: "Searching the web",
  page: "Reading a page",
  card: "Putting it in a card",
  video: "Reading the video",
  find: "Searching live for proven videos",
  creator: "Reading their recent posts",
};

export function stepWords(step: ActiveStep): string {
  const detail = step.detail?.trim();
  if (!detail) return BARE[step.kind];
  switch (step.kind) {
    case "library":
      return `${BARE.library}: ${detail}`;
    case "web":
      return `${BARE.web}: ${detail}`;
    case "page":
      return `Reading ${detail}`;
    case "card":
      return BARE.card;
    case "video":
      return `${BARE.video} on ${detail}`;
    case "find":
      return `${BARE.find}: ${detail}`;
    case "creator":
      return `Reading ${detail}'s recent posts`;
  }
}
