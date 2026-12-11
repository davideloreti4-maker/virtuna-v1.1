/**
 * Discover's words: every
 * fixed string on its screens, and the sentences that count or name something. The screens take
 * their words from here and from the rules' own word functions (`card.ts`, `video-words.ts`,
 * `niches.ts`); a test holds all of them to the words never on screen (teardown, source, channel,
 * scrape, track, usual, thread, Test), but for the video page's "Test on my viewers", the app's Test by
 * its name. "Outlier" is said since 2026-12-05 (owner): the first tab is "Outliers". Pure.
 */

import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { viewsLabel } from "@/lib/multiple-words";

import { PLATFORM_NAMES } from "./video-words";

/** Words written in more than one place, each written once. */
const BIGGEST_JUMP = "Biggest jump";
const FOLLOW_A_CREATOR = "Follow a creator";
const FOLLOW = "Follow";
const TRY_AGAIN = "Try again";
const BACK_TO_DISCOVER = "Back to Discover";
const HELD = "Couldn't be read";
const PULL_THEIR_BEST = "Pull their best videos";
const NO_VIDEOS_YET = "No videos read yet.";

export const DISCOVER_STRINGS = {
  hub: {
    title: "Discover",
    description: "Proven videos to make your own.",
    searchName: "Search",
    clearSearch: "Clear search",
    filter: "Filter",
  },
  tabs: { videos: "Outliers", collections: "Collections", watchlist: "Watchlist" },
  /** The field's placeholder under each tab (spec 2026-12-05): it says what the field searches there.
   *  Each fits a 360-wide phone's field (252 of room at 375; "Search videos, or paste a @handle" needed
   *  263 and was cut, seen live 2026-12-04). */
  placeholders: {
    videos: "Search outliers or a @handle",
    collections: "Search collections",
    watchlist: "Search creators you follow",
  },
  /** The line that says what each tab is. On Outliers it follows the count ("372 outliers · videos that
   *  blew up") while nothing narrows the grid; loose on purpose, as a multiple is measured against the
   *  creator's average, their followers or the niche. Each fits one line on a 375 phone (343 of room;
   *  "… Pull their best videos any time." needed 362 and left "time." alone, seen live 2026-12-05). */
  notes: {
    videos: "videos that blew up",
    collections: "Outliers grouped by format, hook and edit.",
    watchlist: "Creators you follow. Pull their best videos.",
  },
  videos: {
    /** The name of a grid of videos that is not the Outliers tab: a collection's, a pull's, a creator's. */
    list: "Videos",
    clear: "Clear",
    showMore: "Show more",
    noMatch: "No video matches that.",
    failed: "Couldn't load the videos.",
    tryAgain: TRY_AGAIN,
  },
  orders: { views: "Most viewed", jump: BIGGEST_JUMP, newest: "Newest" },
  filter: { title: "Filter", niche: "Niche", platform: "Platform", order: "Order", all: "All" },
  platforms: PLATFORM_NAMES,
  video: {
    title: "Video",
    shaky: "A small account makes this number shaky.",
    save: "Save",
    saveFailed: "Couldn't save this video.",
    removeFailed: "Couldn't remove this video.",
    newTab: ", opens in a new tab",
    why: "Why it works",
    more: "More",
    built: "How it's built",
    remix: "Remix this",
    // The page's first action (funnel spec 3.3): the app's Test on the video's link. "Test" is the word
    // the creator picks in Home's composer, so it is said here, the one place Discover names it.
    test: "Test on my viewers",
    // Over the Test while the creator's first audience still builds (the guided first look): it waits, as
    // it would otherwise read general viewers. Never says how long (the build claims no time left).
    testHeld: "Opens once your 1,000 viewers are built.",
    // In the main button's place on a video of a platform Remix does not read (YouTube, another).
    remixLimit: "Remix works with TikTok and Instagram videos for now.",
    gone: "This video isn't in the library any more.",
    back: BACK_TO_DISCOVER,
    failed: "Couldn't load this video.",
    tryAgain: TRY_AGAIN,
  },
  remixSheet: { title: "What do you want to make from this?", button: "Remix" },
  shelves: {
    formats: "Formats",
    visual_hooks: "Visual hooks",
    editing_styles: "Editing styles",
    signature_series: "Signature series",
  },
  collections: {
    noMatch: "No collection matches that.",
    /** A collection's page before (or without) its name: loading, gone, failed. */
    title: "Collection",
    gone: "This collection isn't in the library any more.",
    back: BACK_TO_DISCOVER,
    failed: "Couldn't load this collection.",
    tryAgain: TRY_AGAIN,
  },
  watchlist: {
    held: HELD,
    pull: PULL_THEIR_BEST,
    openOnTikTok: "Open on TikTok",
    remove: "Remove",
    cancel: "Cancel",
    /** The Follow row's field, by name; its Follow and its refusal are the `follow` words. */
    followRow: FOLLOW_A_CREATOR,
    followPlaceholder: "Paste a @handle or link",
    empty: "Nobody on your watchlist yet",
    noMatch: "No creator matches that.",
    failed: "Couldn't load the watchlist.",
    tryAgain: TRY_AGAIN,
  },
  follow: {
    title: FOLLOW_A_CREATOR,
    fieldName: "TikTok @handle",
    placeholder: "@handle or link",
    button: FOLLOW,
    badInput: "Paste a TikTok @handle or link.",
  },
  pull: {
    button: "Pull",
    notTikTok: "Only TikTok can be read right now.",
    follow: FOLLOW,
    following: "Following",
    order: BIGGEST_JUMP,
    tryAgain: TRY_AGAIN,
  },
  creator: {
    /** The page's title before it knows the creator (loading, gone, failed), as "Collection" and "Video". */
    title: "Creator",
    readAgain: "Read again",
    reading: "Reading…",
    readToday: "Read today. Attila reads a creator once a day.",
    held: HELD,
    heldLine: "Attila couldn't read this account. Read again, or remove it.",
    build: "Build their audience",
    buildLine: "Then simulate your video for their viewers. About two minutes. Free.",
    simulate: "Simulate a video for their viewers",
    /** Choosing their audience for new chats was refused: the Audience page's own sentence. */
    simulateFailed: AUDIENCE_STRINGS.switchFailed,
    pull: PULL_THEIR_BEST,
    videos: "Their videos",
    order: BIGGEST_JUMP,
    noVideos: `${NO_VIDEOS_YET} Read again to get their latest.`,
    /** No videos, and read today: Read again is dimmed, so the sentence does not send them to it. */
    noVideosToday: NO_VIDEOS_YET,
    gone: "This creator isn't on your watchlist.",
    watchlist: "Watchlist",
    failed: "Couldn't load this creator.",
    tryAgain: TRY_AGAIN,
  },
} as const;

/** A count as written: "372", "1,200". */
const count = (n: number): string => n.toLocaleString("en-US");

/** "1 video", "15 videos" (any noun). */
const counted = (n: number, one: string, many: string): string => `${count(n)} ${n === 1 ? one : many}`;

/** A handle written once with its "@". */
const at = (handle: string): string => `@${handle.trim().replace(/^@+/, "")}`;

/** The count line and a watched creator's tally: "372 outliers", "1 outlier". */
export function outlierCount(n: number): string {
  return counted(n, "outlier", "outliers");
}

/** "15 videos", "1 video". */
export function videosCount(n: number): string {
  return counted(n, "video", "videos");
}

/** The count line with a filter on: "Comedy · 85 videos", "Comedy · TikTok · 40 videos". */
export function filterLine(names: readonly string[], n: number): string {
  return [...names, videosCount(n)].join(" · ");
}

/** The filter's button: "Show 85 videos", "Show 1 video". */
export function showVideos(n: number): string {
  return `Show ${videosCount(n)}`;
}

/** A shelf's link: "See all 22". */
export function seeAll(n: number): string {
  return `See all ${count(n)}`;
}

/** Under the pull row, a @handle with no video in the library. */
export function nothingFromHandle(handle: string): string {
  return `Nothing from ${at(handle)} in the library yet.`;
}

/** A watched creator's followers: "162M followers". */
export function followers(n: number): string {
  return `${viewsLabel(n)} ${n === 1 ? "follower" : "followers"}`;
}

/** The empty watchlist's quiet button: "372 outliers are in the library". */
export function libraryHolds(n: number): string {
  return `${outlierCount(n)} ${n === 1 ? "is" : "are"} in the library`;
}

/** The Remove step's question. */
export function removeQuestion(handle: string): string {
  return `Remove ${at(handle)}?`;
}

/** The toast when a remove is refused. */
export function removeRefused(handle: string): string {
  return `Couldn't remove ${at(handle)}.`;
}

/** A card's foot on a creator's page: "106K views", "1 view" (counted as the card's byline and the sheet count). */
export function viewsWords(n: number): string {
  return `${viewsLabel(n)} ${n === 1 ? "view" : "views"}`;
}

/** A space that does not break a line. */
const NO_BREAK = " ";

/**
 * The creator's card line: "@jay.makes · TikTok · read 13 Jul · 12 videos". A part not known is left out
 * with its dot: `handle` null when the heading already is the handle, `read` null when never read, a
 * `videos` of 0 leaves the count out. The line breaks at its dots only: the spaces inside a part ("read 13
 * Jul", "12 videos") are no-break spaces, so a narrow card never ends a line on "read" or "12".
 */
export function creatorLine({ handle, read, videos }: { handle: string | null; read: string | null; videos: number }): string {
  return [handle !== null ? at(handle) : null, PLATFORM_NAMES.tiktok, read, videos > 0 ? videosCount(videos) : null]
    .filter((part): part is string => part !== null)
    .map((part) => part.replace(/ /g, NO_BREAK))
    .join(" · ");
}

/** Under "Simulate a video for their viewers": "Their audience was built 14 Nov." */
export function audienceBuilt(day: string): string {
  return `Their audience was built ${day}.`;
}

/** The toast when Read again fails. */
export function readFailed(handle: string): string {
  return `Couldn't read ${at(handle)}. Try again later.`;
}

/** The More button's name (it shows only its dots): "More: @jay.makes". */
export function creatorMore(handle: string): string {
  return `${DISCOVER_STRINGS.video.more}: ${at(handle)}`;
}

/** The Follow field while Attila reads the account. */
export function readingHandle(handle: string): string {
  return `Reading ${at(handle)}`;
}

/** The toast once followed. */
export function followingToast(handle: string): string {
  return `Following ${at(handle)}`;
}

/** The Follow field's failure. */
export function followFailed(handle: string): string {
  return `Couldn't follow ${at(handle)}. Check the handle and try again.`;
}

/** The Follow field when the account was read but the follow itself was refused: the handle was fine. */
export function followNotSaved(handle: string): string {
  return `Couldn't follow ${at(handle)}. Try again.`;
}

/** The toast when the pull page's Follow is refused. */
export function followRefused(handle: string): string {
  return `Couldn't follow ${at(handle)}.`;
}

/** What a pull reads: a creator (`shown` is "@handle") or words (`shown` is the trimmed words). */
export interface PullTopic {
  kind: "handle" | "words";
  shown: string;
}

const about = (topic: PullTopic): string => `about “${topic.shown}”`;

/** The offer's title: "Pull @jay.makes's best videos", "Pull videos about “meal prep”". */
export function pullTitle(topic: PullTopic): string {
  return topic.kind === "handle" ? `Pull ${at(topic.shown)}'s best videos` : `Pull videos ${about(topic)}`;
}

/** The offer's line. No price (owner 2026-11-27: no credit cost anywhere in the product). */
export function pullLine(topic: PullTopic): string {
  return topic.kind === "handle" ? "Ranked against their own average." : "Read live.";
}

/** While a pull runs. No count, no percent. */
export function pullRunning(topic: PullTopic): string {
  const what = topic.kind === "handle" ? `${at(topic.shown)}'s videos` : `videos ${about(topic)}`;
  return `Reading ${what}. This can take a few minutes.`;
}

/** A pull that found nothing. */
export function pullNone(topic: PullTopic): string {
  return topic.kind === "handle" ? `No standout videos for ${at(topic.shown)}.` : `No standout videos ${about(topic)}.`;
}

/** A pull that failed (with Try again). */
export function pullFailed(topic: PullTopic): string {
  return topic.kind === "handle" ? `Couldn't read ${at(topic.shown)}.` : `Couldn't read videos ${about(topic)}.`;
}

/** The daily limit, with the number from the answer's `limit`. */
export function pullLimit(limit: number): string {
  return `You've pulled ${counted(limit, "time", "times")} today. Try again tomorrow.`;
}

/** A pull's result: "30 videos read". */
export function videosRead(n: number): string {
  return `${videosCount(n)} read`;
}

const shownCount = (n: number | null | undefined): number | null => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null);

/** The pulled sheet's numbers: "18.4M views · 1.2M likes · 3.4K comments"; a missing one is left out; none: null. */
export function pulledNumbers({ views, likes, comments }: { views?: number | null; likes?: number | null; comments?: number | null }): string | null {
  const parts = (
    [
      [views, "view", "views"],
      [likes, "like", "likes"],
      [comments, "comment", "comments"],
    ] as const
  )
    .map(([value, one, many]) => {
      const n = shownCount(value);
      return n === null ? null : `${viewsLabel(n)} ${n === 1 ? one : many}`;
    })
    .filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The small words a title keeps lower-case inside a name (never its first or last word). */
const SMALL_WORDS = new Set(["a", "an", "and", "at", "for", "in", "of", "on", "the", "to", "with"]);

/**
 * A curated collection's name as the new look draws it. The import wrote the same things three ways ("Skit/
 * Humor", "Breakdowns / Explainers", "Clone // Body Double") and capitalised by hand ("Man on Street" beside
 * "Man On Street"): one spaced slash, "w/" said as "with", the small words lower-case inside a name. The
 * stored name is untouched (the old look still draws it); only the words change, never the slug.
 */
export function collectionName(raw: string): string {
  const words = raw
    .replace(/\bw\/\s*/gi, "with ")
    .replace(/\s*\/{1,2}\s*/g, " / ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ");
  return words
    .map((word, i) => (i > 0 && i < words.length - 1 && SMALL_WORDS.has(word.toLowerCase()) ? word.toLowerCase() : word))
    .join(" ");
}
