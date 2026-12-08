/**
 * ALL OF THE LANDING'S PROOF, IN ONE FILE: the rating under the hero's button, creators' results and the founder. (The
 * strip of viral posts under the button and the remixers section are real public posts, not proof: cover-row-data.ts,
 * remixers-data.ts.) When the owner sends the real material, replacing the entries below is the whole change.
 *
 * Today every entry is a MOCK (`mock: true`): realistic-looking, clearly fictional, drawn with its visible "Example" tag
 * wherever it shows, production included while the switch in `proof-gate.ts` is on (owner 2026-12-08: "turn it on in
 * production", not launched to real users). At launch, `LANDING_MOCK_PROOF=off` takes every mock off the live page; a
 * section left with no entry is then not on the page at all.
 *
 * Mock rules: no real person's name, face or numbers (a first name and an initial; initials in grey for a face), no real
 * review platform named, and every mock handle holds a hyphen, which neither a TikTok nor an Instagram handle can, so
 * none can be a real account. A mock has no picture or footage of anyone: the page draws a plain stand-in.
 *
 * Real entries: real people, with their OK to publish; numbers as their own analytics show them; a `url` a visitor can
 * open to check; a rating with the page it is read on. Nothing invented, rounded up or borrowed from another product.
 */

export type Platform = "TikTok" | "Instagram";

/** A rating, where it can be read: "4.9" from "312" reviews on the page that holds them (`source`, with its `url`).
    With `faces`: a few creators' pictures. A mock names no source: no real review platform is ever named beside it. */
export type RatingEntry = {
  mock?: true;
  score: string;
  count: string;
  source?: string;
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
/** One of a creator's two videos: its views as counted, its picture and its clip (real; a mock's are a faceless stock
 *  clip, under /landing/mock/: scripts/landing-mock-clips.mjs). With no picture the pane draws a stand-in. */
export type ResultVideo = { views: string; poster?: string; video?: string };

/**
 * One creator's two videos (owner 2026-12-08: "a video getting a couple hundred views and after Attila millions", as
 * VolumeReel's "These reactions already went viral."): the one posted on a guess and the one tested first. A real entry
 * brings both posts and the account; a mock shows no face, and its clips are stock footage with no one in view.
 */
export type ResultEntry = {
  mock?: true;
  /** "Maya R." */
  name: string;
  handle: string;
  platform: Platform;
  /** before Attila: posted on a guess */
  guessed: ResultVideo;
  /** with Attila: tested on their clones first */
  tested: ResultVideo;
  /** the account, so the result can be checked */
  url: string;
  face?: string;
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
  /** a mock's picture and clip are a faceless stock clip (scripts/landing-mock-clips.mjs) */
  posts: readonly { views: string; handle: string; img?: string; video?: string; url?: string }[];
  /** when the figures were counted */
  counted: string;
};

const MOCK = true as const;

/** Not drawn for now (owner 2026-12-08: "remove the review pill for now"): kept so a real rating can take its place. */
export const RATING: readonly RatingEntry[] = [
  {
    mock: MOCK,
    score: "4.9",
    count: "312",
    url: null,
    faces: [{ initials: "MR" }, { initials: "JK" }, { initials: "PS" }],
  },
];

/* A mock pane's picture and clip: a faceless stock clip and its first frame (Pexels, free licence;
   scripts/landing-mock-clips.mjs). Owner 2026-12-08: "I want to see what it looks like" (no traffic yet). */
export const RESULTS: readonly ResultEntry[] = [
  { mock: MOCK, name: "Maya R.", handle: "@maya-eats-cheap", platform: "TikTok", guessed: { views: "214", poster: "/landing/mock/r1-g.webp", video: "/landing/mock/r1-g.mp4" }, tested: { views: "2.1M", poster: "/landing/mock/r1-t.webp", video: "/landing/mock/r1-t.mp4" }, url: "#" },
  { mock: MOCK, name: "Jordan K.", handle: "@jordan-lifts-daily", platform: "Instagram", guessed: { views: "386", poster: "/landing/mock/r2-g.webp", video: "/landing/mock/r2-g.mp4" }, tested: { views: "1.4M", poster: "/landing/mock/r2-t.webp", video: "/landing/mock/r2-t.mp4" }, url: "#" },
  { mock: MOCK, name: "Priya S.", handle: "@priya-plans-trips", platform: "TikTok", guessed: { views: "451", poster: "/landing/mock/r3-g.webp", video: "/landing/mock/r3-g.mp4" }, tested: { views: "3.2M", poster: "/landing/mock/r3-t.webp", video: "/landing/mock/r3-t.mp4" }, url: "#" },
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
      { views: "12.4M", handle: "@alex-builds-things", img: "/landing/mock/f1.webp", video: "/landing/mock/f1.mp4" },
      { views: "8.1M", handle: "@alex-builds-things", img: "/landing/mock/f2.webp", video: "/landing/mock/f2.mp4" },
      { views: "5.6M", handle: "@alex-tries-it", img: "/landing/mock/f3.webp", video: "/landing/mock/f3.mp4" },
    ],
    counted: "Dec 8, 2026",
  },
];
