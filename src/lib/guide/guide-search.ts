/**
 * guide-search.ts — Discover's first search in the guide (funnel spec 3.3, screen 8): the creator's own
 * words over the library Discover already holds (free: `searchVideos`, no pull). Discover's search wants
 * every word, so a phrase like "budget meals for students" usually finds nothing; this picks what finds
 * the most: the phrase when it finds three or more, else the single word that finds the most (three or
 * more), else the phrase or that word when either finds anything, else the whole library. Pure.
 */
import { discoverSearchText } from "@/lib/discover-next/discover-view";
import { searchVideos } from "@/lib/discover-next/grid";
import type { CardVideo } from "@/lib/discover-next/hub-data";

const ENOUGH = 3;
const STOP = new Set([
  "a", "an", "and", "the", "for", "of", "to", "in", "on", "with", "my", "your", "about", "how", "i", "me",
  "is", "are", "at", "by", "from", "or", "videos", "video", "content", "tips", "stuff", "things", "people",
]);

export function guideQueryOf(words: string | null, videos: readonly CardVideo[]): string {
  const text = discoverSearchText((words ?? "").replace(/,/g, " ").replace(/\s+/g, " "));
  if (!text) return "";
  const phrase = searchVideos(videos, text).length;
  if (phrase >= ENOUGH) return text;

  let best = "";
  let bestCount = 0;
  for (const word of new Set(text.toLowerCase().split(" "))) {
    if (word.length < 3 || STOP.has(word)) continue;
    const n = searchVideos(videos, word).length;
    if (n > bestCount) {
      best = word;
      bestCount = n;
    }
  }
  if (bestCount >= ENOUGH) return best;
  if (phrase > 0) return text;
  return bestCount > 0 ? best : "";
}
