/**
 * guide-search.ts — Discover's first search in the guide (funnel spec 3.3, screen 8): the creator's own
 * words over the library Discover already holds (free: `searchVideos`, no pull). Discover's search wants
 * every word, so a phrase like "budget meals for students" usually finds nothing; this picks what finds
 * the most: the phrase when it finds three or more, else the single word that finds the most (three or
 * more), else the phrase or that word when either finds anything, else the whole library. Pure.
 *
 * The search matches inside words ("gen" finds "oxygen", "genius"), so a single word is one of four
 * letters or more and not a stop word; of two that find as many, the longer. A fragment is never the
 * search (coach card 3 quotes it).
 */
import { discoverSearchText } from "@/lib/discover-next/discover-view";
import { searchVideos } from "@/lib/discover-next/grid";
import type { CardVideo } from "@/lib/discover-next/hub-data";

const ENOUGH = 3;
/** The shortest single word the search may be: shorter ones match inside too many other words. */
const MIN_WORD = 4;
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
    if (word.length < MIN_WORD || STOP.has(word)) continue;
    const n = searchVideos(videos, word).length;
    if (n > bestCount || (n === bestCount && n > 0 && word.length > best.length)) {
      best = word;
      bestCount = n;
    }
  }
  if (bestCount >= ENOUGH) return best;
  if (phrase > 0) return text;
  return bestCount > 0 ? best : "";
}

/**
 * The guided grid (screen 8 says "Open the first one", and screen 9 offers the Test): the videos the Test
 * reads (`testable`) first, then the rest, each group in the order it came. None is hidden. A new array.
 */
export function testableFirst(videos: readonly CardVideo[]): CardVideo[] {
  return [...videos.filter((v) => v.testable === true), ...videos.filter((v) => v.testable !== true)];
}
