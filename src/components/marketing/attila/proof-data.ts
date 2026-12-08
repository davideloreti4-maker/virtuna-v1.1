/**
 * ALL OF THE LANDING'S PROOF, IN ONE FILE: the rating under the hero's button, the creators using the remix method
 * (the strip under it), creators' results, their own videos, and the founder. When the owner sends the real material, replacing the entries below is the whole change.
 *
 * Today every entry is a MOCK (`mock: true`): realistic-looking, clearly fictional. Each one is drawn with its visible
 * MOCK tag wherever it shows, production included while the switch in `proof-gate.ts` is on (owner 2026-12-08: "ship
 * with mock"; not launched to real users). Switched off, production draws no mock, and a section left with no entry is
 * not on the page at all.
 *
 * Mock rules: no real person's name or face (first name and an initial; initials in grey for a face), and every mock
 * handle holds a hyphen, which neither a TikTok nor an Instagram handle can, so none can be a real account. Mock
 * pictures and videos are plain generated placeholders (`/landing/mock/`).
 *
 * Real entries: real people, with their OK to publish; numbers as their own analytics show them; a `url` a visitor can
 * open to check; a rating with the page it is read on. Nothing invented, rounded up or borrowed from another product.
 */

export type Platform = "TikTok" | "Instagram";

/** A rating, where it can be read: "4.9" from "312" reviews on "Whop". With `faces`: a few creators' pictures. */
export type RatingEntry = {
  mock?: true;
  score: string;
  count: string;
  source: string;
  /** the page the rating is read on; a mock has none */
  url: string | null;
  /** up to three small pictures of creators (with their OK); none: their initials in grey */
  faces: readonly { initials: string; src?: string }[];
};

/**
 * A creator's result: one account, before and after. The big figure is `before` → `after` of `measure`; the two
 * profile screenshots are theirs, unedited (a mock draws a plain stand-in from the numbers); `stats` are up to two
 * more figures from their own analytics.
 */
export type ResultEntry = {
  mock?: true;
  /** "Maya R." */
  name: string;
  handle: string;
  platform: Platform;
  /** what the big figure counts: "Followers", "Views a video", "Earned a month" */
  measure: string;
  before: string;
  after: string;
  /** the dates of the two screenshots ("Sep 2"), and the days between them */
  beforeDate: string;
  afterDate: string;
  days: number;
  /** their profile, as screenshots (real); a mock has none and draws `profile` instead */
  shots?: { before: string; after: string };
  /** a mock's stand-in screenshots: the profile's counts (following, followers, likes), before and after */
  profile?: { before: readonly [string, string, string]; after: readonly [string, string, string] };
  stats: readonly { figure: string; label: string }[];
  /** the account, so the result can be checked */
  url: string;
  face?: string;
};

/** A line of a creator's own caption, as their video shows it: from `at` to `end` seconds. */
export type Cue = { at: number; end: number; text: string };

/**
 * A creator's own 9:16 video about the result. It is fetched only when a visitor taps it, plays in place muted with
 * its captions, and a second tap turns the sound on. "See the post ↗" opens the original.
 */
export type VoiceEntry = {
  mock?: true;
  handle: string;
  platform: Platform;
  /** "38K followers" */
  followers: string;
  /** the result in a few words, over the quote: "1.1M views", "$2,400 in a month" */
  result: string;
  /** one line, in their words */
  quote: string;
  video: string;
  poster: string;
  captions: readonly Cue[];
  /** the post itself */
  url: string;
};

/**
 * A creator who grew by remixing formats that already worked (owner 2026-12-08: "Creators using the remix method"):
 * one of their viral videos as its cover, its views and their @. The strip under the hero's button does not link out
 * (in an in-app browser that would take the visitor away); `url` is kept so each entry can be checked.
 */
export type RemixerEntry = {
  mock?: true;
  handle: string;
  /** the video's views, as the platform shows them: "4.2M" */
  views: string;
  /** the video's cover, 9:16 */
  poster: string;
  url: string;
};

/** The founder: a face, a name, two lines in their own words, three figures from their own accounts, three posts. */
export type FounderEntry = {
  mock?: true;
  name: string;
  role: string;
  photo?: string;
  initials: string;
  quote: string;
  stats: readonly { figure: string; label: string }[];
  posts: readonly { views: string; handle: string; img?: string; url?: string }[];
  /** when the figures were counted */
  counted: string;
};

const MOCK = true as const;

export const RATING: readonly RatingEntry[] = [
  {
    mock: MOCK,
    score: "4.9",
    count: "312",
    source: "Whop",
    url: null,
    faces: [{ initials: "MR" }, { initials: "JK" }, { initials: "PS" }],
  },
];

export const REMIXERS: readonly RemixerEntry[] = [
  { mock: MOCK, handle: "@kai-cooks-cheap", views: "4.2M", poster: "/landing/mock/remix-1.webp", url: "#" },
  { mock: MOCK, handle: "@mara-tries-it", views: "2.8M", poster: "/landing/mock/remix-2.webp", url: "#" },
  { mock: MOCK, handle: "@jo-lifts-early", views: "1.9M", poster: "/landing/mock/remix-3.webp", url: "#" },
  { mock: MOCK, handle: "@dev-on-a-budget", views: "1.3M", poster: "/landing/mock/remix-4.webp", url: "#" },
  { mock: MOCK, handle: "@lu-paints-daily", views: "980K", poster: "/landing/mock/remix-5.webp", url: "#" },
  { mock: MOCK, handle: "@sam-explains-money", views: "760K", poster: "/landing/mock/remix-6.webp", url: "#" },
];

export const RESULTS: readonly ResultEntry[] = [
  {
    mock: MOCK,
    name: "Maya R.",
    handle: "@maya-eats-cheap",
    platform: "TikTok",
    measure: "Followers",
    before: "1,204",
    after: "48.6K",
    beforeDate: "Sep 2",
    afterDate: "Oct 17",
    days: 45,
    profile: { before: ["212", "1,204", "9,810"], after: ["240", "48.6K", "1.9M"] },
    stats: [
      { figure: "2.3M", label: "views, one post" },
      { figure: "$3,800", label: "first brand deal" },
    ],
    url: "#",
  },
  {
    mock: MOCK,
    name: "Jordan K.",
    handle: "@jordan-lifts-daily",
    platform: "Instagram",
    measure: "Views a video",
    before: "820",
    after: "61K",
    beforeDate: "Aug 4",
    afterDate: "Sep 3",
    days: 30,
    profile: { before: ["96", "3,410", "41"], after: ["118", "22.7K", "64"] },
    stats: [
      { figure: "1.1M", label: "views, one Reel" },
      { figure: "19.3K", label: "new followers" },
    ],
    url: "#",
  },
  {
    mock: MOCK,
    name: "Priya S.",
    handle: "@priya-plans-trips",
    platform: "TikTok",
    measure: "Earned a month",
    before: "$0",
    after: "$5,100",
    beforeDate: "Jul 1",
    afterDate: "Aug 30",
    days: 60,
    profile: { before: ["301", "8,730", "112K"], after: ["322", "71.4K", "2.6M"] },
    stats: [
      { figure: "4.1M", label: "views, one post" },
      { figure: "3", label: "brand deals" },
    ],
    url: "#",
  },
];

export const VOICES: readonly VoiceEntry[] = [
  {
    mock: MOCK,
    handle: "@sam-fixes-bikes",
    platform: "TikTok",
    followers: "38K followers",
    result: "1.1M views",
    quote: "I tested three openings. The one I almost cut got 1.1M.",
    video: "/landing/mock/voice-1.mp4",
    poster: "/landing/mock/voice-1.webp",
    captions: [
      { at: 0, end: 2.2, text: "I tested three openings on my viewers" },
      { at: 2.2, end: 4.4, text: "the one I almost cut came out on top" },
      { at: 4.4, end: 6, text: "1.1 million views" },
    ],
    url: "#",
  },
  {
    mock: MOCK,
    handle: "@lena-paints-small",
    platform: "Instagram",
    followers: "12K followers",
    result: "$2,400 in a month",
    quote: "My first month that paid rent. Every Reel tested first.",
    video: "/landing/mock/voice-2.mp4",
    poster: "/landing/mock/voice-2.webp",
    captions: [
      { at: 0, end: 2, text: "every Reel I post now, I test first" },
      { at: 2, end: 4, text: "first month it paid my rent" },
      { at: 4, end: 6, text: "$2,400" },
    ],
    url: "#",
  },
  {
    mock: MOCK,
    handle: "@theo-cooks-late",
    platform: "TikTok",
    followers: "9K followers",
    result: "220 → 31K views a video",
    quote: "I stole the format, made it mine, and it stuck.",
    video: "/landing/mock/voice-3.mp4",
    poster: "/landing/mock/voice-3.webp",
    captions: [
      { at: 0, end: 2, text: "I took a format that blew up" },
      { at: 2, end: 4, text: "made it mine, tested the hook" },
      { at: 4, end: 6, text: "now every video does 30K" },
    ],
    url: "#",
  },
];

export const FOUNDER: readonly FounderEntry[] = [
  {
    mock: MOCK,
    name: "Alex M.",
    role: "Founder, Attila",
    initials: "AM",
    quote: "I stole formats that worked, tested every hook, and grew my own accounts with it. Then I built Attila.",
    stats: [
      { figure: "2.1M", label: "followers on my accounts" },
      { figure: "480M", label: "views on my videos" },
      { figure: "$310K", label: "earned from them" },
    ],
    posts: [
      { views: "12.4M", handle: "@alex-builds-things" },
      { views: "8.1M", handle: "@alex-builds-things" },
      { views: "5.6M", handle: "@alex-tries-it" },
    ],
    counted: "Dec 8, 2026",
  },
];
