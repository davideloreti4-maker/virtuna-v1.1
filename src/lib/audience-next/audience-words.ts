/**
 * audience-words.ts — every word the Audience part shows (spec 2026-11-25-audience, section 6), with the
 * building view's quiet `keepOpen` line. Components take their words from here and never type one.
 *
 * Pure: no React, no clock (`readOn` is given `now`). Dates are UTC days, so the server and the browser write
 * the same one. The multiple is rounded as After posting rounds it (`roundRatio` of `src/lib/posted/posted.ts`).
 * A function given a handle takes it with or without its "@" and writes it with one.
 *
 * Never said here: persona, calibrate, sync, source, simulated (as a kind of audience), test, thread,
 * Audiences, General (`__tests__/audience-words.test.ts` scans every string and output).
 */
import { roundRatio } from "@/lib/posted/posted";
import { viewsWord } from "@/lib/posted/posted-words";
import type { AudienceKind, Whose } from "./audience-model";

/** Every fixed string of the part, word for word. */
export const AUDIENCE_STRINGS = {
  title: "Audience",
  ringTotal: "1,000",
  ringUnit: "viewers",
  useForNewChats: "Use for new chats",
  readAgain: "Read again",
  describedBy: "Described by you",
  anotherCreator: "Another creator",
  yourAccount: "Your account",
  more: "More",
  works: "What works with them",
  flat: "What falls flat",
  judge: "How they judge a video",
  followers: "Followers",
  likes: "Likes",
  posts: "Posts",
  usualViews: "Usual views",
  noCaption: "No caption",
  loading: "Loading your audience",
  loadFailed: "Couldn't load your audience.",
  tryAgain: "Try again",
  noneTitle: "These are general viewers",
  noneText: "Read your TikTok account and Attila simulates for the people who watch you. About two minutes, free.",
  buildMine: "Build my audience",
  describeInstead: "Describe one instead",
  switcherTitle: "Audience",
  switcherLine: "Whose viewers Attila simulates",
  newAudience: "New audience",
  newAudienceLine: "From an account or a description",
  rename: "Rename",
  save: "Save",
  cancel: "Cancel",
  close: "Close",
  deleteAudience: "Delete audience",
  delete: "Delete",
  disconnect: "Disconnect",
  removeLine: "Chats that use this audience go back to general viewers. This can't be undone.",
  renameFailed: "Couldn't rename that audience.",
  deleteFailed: "Couldn't delete that audience.",
  switchFailed: "Couldn't switch the audience.",
  doorOwn: "Your TikTok account",
  doorOwnLine: "Built from your own videos",
  doorOther: "Another creator",
  doorOtherLine: "Any public TikTok account",
  doorDescribe: "Describe them",
  doorDescribeLine: "Write who they are",
  ownPlaceholder: "@yourhandle",
  otherPlaceholder: "@handle",
  describePlaceholder: "Who are they, and what makes them stop scrolling?",
  ownField: "Your TikTok handle",
  otherField: "Their TikTok handle",
  describeField: "Who they are",
  build: "Build audience",
  buildLine: "About two minutes. Free.",
  onlyTikTok: "Instagram and YouTube can't be read into an audience yet.",
  connectOnProfile: "Connect them on your profile",
  building: "Building your audience",
  slow: "Taking longer than usual.",
  thinTitle: "Couldn't read enough yet",
  useGeneral: "Use general viewers",
  tryAnother: "Try another account",
  changeDescription: "Change the description",
  accountNotFound: "Account not found. Check the handle. Private accounts can't be read.",
  describeFailed: "Couldn't build from that description. Try again.",
  keptAsWas: "The groups stay as they were.",
  stepDone: "done",
  stepNow: "now",
  stepNext: "next",
  keepOpen: "Keep this page open.",
  back: "Back",
  // A build from a description already on its way, met again from another page (a toast).
  stillBuilding: "Attila is still building that audience.",
  // The overview and Compare (spec 2026-12-05-audience-overview, section 6).
  compare: "Compare",
  compareLine: "Two side by side, group by group",
  versus: "vs",
  noGroupsYet: "No groups yet",
  usedForNewChats: "Used for new chats",
  inviteCreator: "Compare with another creator",
  // Never "General viewers": a capital "General" names the General audience, which is not offered.
  viewersInGeneral: "Viewers in general",
  viewersInGeneralLine: "Who Attila simulates without an audience",
  noGap: "No gap between them",
  overviewLoadFailed: "Couldn't load this page.",
  overviewLoading: "Loading the overview",
  compareLoading: "Loading the comparison",
  // Insight-first (spec 2026-12-06-audience-insight-first, section 8).
  tryVideo: "Try a video on them",
  ideas: "Ideas for them",
  whoTheyAre: "Who they are",
  inASentence: "In a sentence",
  interests: "Interests",
  both: "Both",
  // Compare's mark for a side with no text: drawn hidden from a screen reader, which hears `noTextSpoken`.
  noText: "—",
  noTextSpoken: "Nothing yet",
} as const;

const S = AUDIENCE_STRINGS;
const COUNT = new Intl.NumberFormat("en-US");

const PLATFORM_NAMES: Readonly<Record<string, string>> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube" };

/** A platform's name as the page writes it; null for one with no name ("custom", unknown, none). */
export function platformName(platform: string | null | undefined): string | null {
  return typeof platform === "string" ? (PLATFORM_NAMES[platform] ?? null) : null;
}

/** "@handle", from a handle with or without its "@". */
const at = (handle: string) => `@${handle.trim().replace(/^@+/, "")}`;

/** "12 videos", "1 video"; null for none or an unknown count. */
function videoCount(n: number | null | undefined): string | null {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return null;
  return `${COUNT.format(n)} ${n === 1 ? "video" : "videos"}`;
}

const joined = (parts: ReadonlyArray<string | null>) => parts.filter((p): p is string => p !== null && p !== "").join(" · ");

/** "share of your viewers" / "share of their viewers" / "share of the viewers". */
export const shareOf = (whose: Whose): string => `share of ${whose} viewers`;

/** "All 10": the row that opens the rest of the groups. */
export const allGroups = (n: number): string => `All ${n}`;

/** "114 of 1,000 viewers". */
export const groupCount = (count: number): string => `${COUNT.format(count)} of ${S.ringTotal} ${S.ringUnit}`;

/** "Seen in your numbers" / "Seen in their numbers" / "Seen in the numbers". */
export const seenIn = (whose: Whose): string => `Seen in ${whose} numbers`;

/** "Your videos Attila read" / "Their videos Attila read". */
export const videosTitle = (whose: Whose): string => `${whose[0]!.toUpperCase()}${whose.slice(1)} videos Attila read`;

/** "20× your usual", "1.9× their usual", "under 0.1× your usual": After posting's rounding. */
export function timesUsual(ratio: number, whose: Whose): string {
  if (!(ratio >= 0.1)) return `under 0.1× ${whose} usual`;
  return `${roundRatio(ratio)}× ${whose} usual`;
}

/** "Future tech · 6". */
export const topicChip = (name: string, count: number): string => `${name} · ${COUNT.format(count)}`;

const DAY_MONTH = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", timeZone: "UTC" });

/** "read 14 Aug"; in another year than `now`'s "read 14 Aug 2025"; never "Sept"; null for no date or a bad one. */
export function readOn(iso: string | null | undefined, now: Date): string | null {
  if (typeof iso !== "string" || iso.trim() === "") return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  const parts = DAY_MONTH.formatToParts(date);
  const day = parts.find((p) => p.type === "day")?.value;
  const month = parts.find((p) => p.type === "month")?.value.slice(0, 3); // a locale's "Sept" is "Sep"
  if (!day || !month) return null;
  const year = date.getUTCFullYear();
  return year === now.getUTCFullYear() ? `read ${day} ${month}` : `read ${day} ${month} ${year}`;
}

/**
 * The source card's line: "TikTok · read 14 Aug · 12 videos"; another creator's starts "Another creator · ";
 * a part that is not known is left out; a described audience is "Described by you".
 */
export function sourceLine(kind: AudienceKind, platform: string | null, read: string | null, videos: number | null): string {
  if (kind === "described") return S.describedBy;
  return joined([kind === "other" ? S.anotherCreator : null, accountLine(platform, read, videos)]);
}

/** The account's part of a source line, whoever it belongs to: "TikTok · read 14 Aug · 12 videos" ("" when
 *  nothing is known). The line under a card titled "Your account" or "Another creator". */
export function accountLine(platform: string | null, read: string | null, videos: number | null): string {
  return joined([platformName(platform), read, videoCount(videos)]);
}

/** The switcher's line: "TikTok · 12 videos read" (or "TikTok"), "Another creator · TikTok", "Described by you". */
export function choiceLine(kind: AudienceKind, platform: string | null, videos: number | null): string {
  if (kind === "described") return S.describedBy;
  if (kind === "other") return joined([S.anotherCreator, platformName(platform)]);
  const read = videoCount(videos);
  return joined([platformName(platform), read === null ? null : `${read} read`]);
}

/** The toast after a switch: "New chats use @nia.tests". */
export const newChatsUse = (label: string): string => `New chats use ${label}`;

/** More's item for an account's audience: "Disconnect @nia.tests". */
export const disconnectItem = (handle: string): string => `${S.disconnect} ${at(handle)}`;

/** "Disconnect @nia.tests?". */
export const disconnectQuestion = (handle: string): string => `${S.disconnect} ${at(handle)}?`;

/** "Delete Busy parents who meal-prep?". */
export const deleteQuestion = (name: string): string => `${S.delete} ${name}?`;

/** "Couldn't disconnect @nia.tests.". */
export const disconnectFailed = (handle: string): string => `Couldn't disconnect ${at(handle)}.`;

/** The rename field's name: "Rename @nia.tests". */
export const renameLabel = (name: string): string => `${S.rename} ${name}`;

/** More's name (it shows only its dots): "More: @nia.tests". */
export const moreLabel = (name: string): string => `${S.more}: ${name}`;

/** The pill's name (it shows the name and a caret: what it does is said here): "Audience: @nia.tests". */
export const pillLabel = (name: string): string => `${S.switcherTitle}: ${name}`;

/** A read of this account already on its way, met again from another page (a toast): "Attila is still reading @nia.tests.". */
export const stillReading = (handle: string): string => `Attila is still reading ${at(handle)}.`;

/** Read again's question: "Attila reads @nia.tests again and rebuilds the groups. About two minutes.". */
export const readAgainLine = (handle: string): string => `Attila reads ${at(handle)} again and rebuilds the groups. About two minutes.`;

/** The building state's card: "From your videos" / "From their videos". */
export const fromVideos = (whose: Whose): string => `From ${whose} videos`;

/** "12 read". */
export const readCount = (n: number): string => `${COUNT.format(n)} read`;

/** The name of what an account posts about (the topics under its read videos): "What you post about" / "What they post about". */
export const postsAbout = (whose: Whose): string => `What ${whose === "your" ? "you" : "they"} post about`;

/** Why a read gave too little: about the handle, or, with none, about the description. */
export function thinWhy(handle: string | null): string {
  if (handle !== null && handle.trim().replace(/^@+/, "") !== "") return `${at(handle)} doesn't have enough public videos to read yet.`;
  return "There weren't enough videos for that description yet.";
}

/** A row's views for screen readers: "259K views", "1 view". */
export const viewsLabel = (views: string): string => `${views} ${views === "1" ? "view" : "views"}`;

/** "24%"; "—" for a group the audience does not have. */
export const percentWord = (n: number | null): string => (n === null ? "—" : `${n}%`);

/** "24% vs 10%". */
export const versusWord = (a: number | null, b: number | null): string => `${percentWord(a)} ${S.versus} ${percentWord(b)}`;

/** Compare's headline: "Biggest gap: Commenters, 24% vs 10%". */
export const biggestGap = (name: string, a: number, b: number): string => `Biggest gap: ${name}, ${versusWord(a, b)}`;

/** Compare's foot: "Open @leo.makes". */
export const openAudience = (name: string): string => `Open ${name}`;

/** A Compare row for screen readers: "Commenters: @leo.makes 24%, Viewers in general 10%". */
export const compareRowLabel = (group: string, aName: string, a: number | null, bName: string, b: number | null): string =>
  `${group}: ${aName} ${percentWord(a)}, ${bName} ${percentWord(b)}`;

/** A Compare picker's spoken name: "Compare, left: @leo.makes". */
export const pickerLabel = (side: "a" | "b", name: string): string => `${S.compare}, ${side === "a" ? "left" : "right"}: ${name}`;

const DAY_MS = 86_400_000;

/** Whole UTC days from `iso` to `now`; a date ahead of `now` is 0; null for no date or a bad one. */
export function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (typeof iso !== "string" || iso.trim() === "") return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(now.getTime() / DAY_MS) - Math.floor(ms / DAY_MS));
}

/** "Read today", "Read yesterday", "Read 12 days ago"; from 60 days "Read 2 months ago" (a month is 30 days);
 *  "" for a count that is not a number (callers pass `daysSince`'s non-null result: never shown). */
export function readAgo(days: number): string {
  if (!Number.isFinite(days)) return "";
  if (days <= 0) return "Read today";
  if (days === 1) return "Read yesterday";
  if (days < 60) return `Read ${days} days ago`;
  return `Read ${Math.floor(days / 30)} months ago`;
}

/** Short words a tag spells in capitals. */
const ACRONYMS: Readonly<Record<string, string>> = {
  ai: "AI", asmr: "ASMR", diy: "DIY", fyp: "FYP", grwm: "GRWM", nyc: "NYC", ootd: "OOTD", pov: "POV", ugc: "UGC", vfx: "VFX",
};

/** A stored interest tag as words: "visual_effects" → "Visual effects", "ai_art" → "AI art"; nothing left is null. */
export function interestWord(tag: string): string | null {
  const words = tag.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean).map((w) => ACRONYMS[w] ?? w);
  if (words.length === 0) return null;
  const [first, ...rest] = words as [string, ...string[]];
  const lead = first === first.toUpperCase() ? first : `${first[0]!.toUpperCase()}${first.slice(1)}`;
  return [lead, ...rest].join(" ");
}

/** Ideas for them's pre-filled field (Make): what works with this audience, as the read wrote it. */
export const ideasPrompt = (works: string): string =>
  `Give me video ideas that would work with this audience. What works with them: ${works.trim()}`;

const lowerFirst = (s: string): string => (s === "" ? s : `${s[0]!.toLowerCase()}${s.slice(1)}`);

/** An overview card with groups and no summary: "Mostly silent viewers and commenters"; one group: "Mostly silent viewers". */
export const mostly = (a: string, b: string | null): string =>
  b === null ? `Mostly ${lowerFirst(a)}` : `Mostly ${lowerFirst(a)} and ${lowerFirst(b)}`;

/** Compare's interests: "Only @leo.makes". */
export const onlyOf = (label: string): string => `Only ${label}`;

/** A line of Compare's interests: "Both: Magic, AI art", "Only @leo.makes: Travel". */
export const interestLine = (head: string, items: readonly string[]): string => `${head}: ${items.join(", ")}`;

/** Compare's headline when no gap reaches `HEADLINE_GAP_MIN`: "Their groups are within 3 points" ("1 point"). */
export const groupsClose = (n: number): string => `Their groups are within ${n} ${n === 1 ? "point" : "points"}`;

/** "86.5M followers", "1 follower". */
export const followersWord = (n: number): string => `${viewsWord(n)} ${n === 1 ? "follower" : "followers"}`;

/**
 * The identity row's line: "TikTok · 86.5M followers"; another creator's starts "Another creator · "; a
 * description's is "Described by you"; "" when nothing is known. The overview gives no followers.
 */
export function factsLine(kind: AudienceKind, platform: string | null, followers: string | null): string {
  if (kind === "described") return S.describedBy;
  return joined([kind === "other" ? S.anotherCreator : null, platformName(platform), followers]);
}
