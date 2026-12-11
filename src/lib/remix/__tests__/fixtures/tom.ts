/**
 * The @tom remix as prod stores it, built from a read-only SELECT (2026-12-11) of one real `remix_blueprints` row
 * (2026-11-25) and its three `remix-card` blocks. The row id is withheld (this repo is public): `TOM_BLUEPRINT_ID` is
 * made up, in the same nanoid-12 shape. Blueprint and scripts are the row's text verbatim. The real `whyPlain` is
 * absent (stored before it existed); `madeFor`, `why`, `swap`, `verdict` and `likes` do not exist on any row yet.
 *
 * NOT real: the id, and every media path. A real answer carries signed storage URLs, and this repo is public, so
 * frames, scrub stills and clips are fake site paths (6 beat frames, the full 30-still scrub grid, and the run's 6
 * clips). The cover is the export's placeholder. `angle` was long per card and is shortened. `sourceUrl` (the row's
 * `source_video_id`, which holds the source post URL) was not in the export: it is the proof's public post URL.
 */
import type { BlueprintAnswer } from "../../blueprint-answer";
import type { RemixCardBlock } from "@/lib/tools/blocks";

export const TOM_BLUEPRINT_ID = "tomRemixDev1";
const POST_URL = "https://www.tiktok.com/@tom/video/7197844316943928577";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const keyed = (n: number, path: (i: number) => string): Record<number, string> =>
  Object.fromEntries(range(n).map((i) => [i, path(i)]));

export const TOM_ANSWER: BlueprintAnswer = {
  blueprint: {
    duration_s: 19, has_speech: true, words_per_second: 2.95, from_fixed_buckets: false,
    beats: [
      { index: 0, role: "hook", t_start: 0, t_end: 2, duration_s: 2, spoken: "If you catch it, you keep it.", spoken_span_s: null, on_screen_text: "IF YOU CATCH IT", visual_event: "Man in black holds up green wrapped gift; text overlay 'IF YOU CATCH IT' appears.", audio_event: "Opening statement with background music", cuts: 1, weakness: null },
      { index: 1, role: "hook", t_start: 2, t_end: 3, duration_s: 1, spoken: "If you catch it, you keep it. [inaudible]", spoken_span_s: 2, on_screen_text: "?", visual_event: "Gift thrown into air with red trajectory line and question mark graphic.", audio_event: "Sound effect and transition", cuts: 1, weakness: null },
      { index: 2, role: "setup", t_start: 3, t_end: 4, duration_s: 1, spoken: null, spoken_span_s: null, on_screen_text: "?", visual_event: "Gift thrown into air with red trajectory line and question mark graphic.", audio_event: "Sound effect and transition", cuts: 1, weakness: null },
      { index: 3, role: "turn", t_start: 4, t_end: 9, duration_s: 5, spoken: "[inaudible] Let's see what he got. Damn. You needed those? Respect bro.", spoken_span_s: null, on_screen_text: "DAMN\nIT'S ALRIGHT ACTUALLY", visual_event: "Man catches gift, opens it to reveal Huggies diapers, text 'DAMN' and 'IT'S ALRIGHT ACTUALLY'.", audio_event: "Dialogue exchange", cuts: 1, weakness: null },
      { index: 4, role: "payoff", t_start: 9, t_end: 13, duration_s: 4, spoken: "You needed those? Respect bro. Catch it, you keep it. Oh! Open it up, open it up.", spoken_span_s: null, on_screen_text: "CATCH IT\nAIRPODS", visual_event: "Second throw initiated; small box flies up with graphic revealing 'AIRPODS'.", audio_event: "Repetition of hook phrase", cuts: 1, weakness: null },
      { index: 5, role: "close", t_start: 13, t_end: 19, duration_s: 6, spoken: "Oh! Open it up, open it up. Brand new AirPods! Let's go!", spoken_span_s: null, on_screen_text: "OPEN IT UP X2\nBRAND NEW AIRPODS", visual_event: "Group jumps, one man catches box, opens it to find AirPods, text 'BRAND NEW AIRPODS'.", audio_event: "Announcement and celebration", cuts: 1, weakness: null },
    ],
  },
  script: [
    [
      { index: 0, spoken: "If you catch it, you keep it.", on_screen_text: "IF YOU CATCH IT", shot: "Top-Down: Chef holds a crumpled, dirty napkin. Text overlay appears.", repair: "" },
      { index: 1, spoken: "Ready?", on_screen_text: "?", shot: "Top-Down: Napkin is flicked upward out of frame.", repair: "" },
      { index: 2, spoken: "", on_screen_text: "?", shot: "Top-Down: Napkin falls back down. Red trajectory line guides eye to center.", repair: "" },
      { index: 3, spoken: "Damn. You needed that? Respect.", on_screen_text: "DAMN\nIT'S ALRIGHT ACTUALLY", shot: "Top-Down: Chef catches napkin, shakes head, smiles. Text 'DAMN' pops.", repair: "" },
      { index: 4, spoken: "Catch it, you keep it. Oh! Open it up.", on_screen_text: "CATCH IT\nAIRPODS", shot: "Top-Down: Chef tosses a sleek, white recipe card. Graphic shows a checkmark.", repair: "" },
      { index: 5, spoken: "Brand New Meal Plan! Let's go!", on_screen_text: "OPEN IT UP X2\nBRAND NEW MEAL PLAN", shot: "Top-Down: Chef catches card, points to camera, text 'SAVE THIS' appears.", repair: "" },
    ],
    [
      { index: 0, spoken: "If you catch it, you keep it.", on_screen_text: "IF YOU CATCH IT", shot: "Close-up: Chef holds up a heavy, gleaming cast-iron skillet directly into the lens. Background is pitch black.", repair: "" },
      { index: 1, spoken: "Ready?", on_screen_text: "?", shot: "Extreme Close-up: The skillet leaves the chef's fingers, blurring slightly as it moves toward the camera.", repair: "" },
      { index: 2, spoken: "", on_screen_text: "?", shot: "POV Shot: The skillet flies toward the viewer. A red trajectory line graphic traces its path upward.", repair: "" },
      { index: 3, spoken: "Damn. You needed that? Respect.", on_screen_text: "DAMN\nIT'S ALRIGHT ACTUALLY", shot: "Wide Shot: Chef catches the skillet with one hand, looks at the camera, then shrugs with a smile. Text pops up.", repair: "" },
      { index: 4, spoken: "Catch it, you keep it. Oh! Open it up.", on_screen_text: "CATCH IT\nAIRPODS", shot: "Medium Shot: Chef throws a small, wrapped box into the air. Graphic reveals 'NEW PAN' inside the box outline.", repair: "" },
      { index: 5, spoken: "Brand new Le Creuset! Let's go!", on_screen_text: "OPEN IT UP X2\nBRAND NEW LE CREUSET", shot: "Action Shot: Chef catches the box, rips it open to reveal a bright orange Dutch oven, jumps in celebration.", repair: "" },
    ],
    [
      { index: 0, spoken: "If you catch it, you keep it.", on_screen_text: "IF YOU CATCH IT", shot: "Close-up: Chef holds up a single, ugly raw onion. Text overlay appears instantly.", repair: "" },
      { index: 1, spoken: "Go.", on_screen_text: "?", shot: "Close-up: Onion is tossed straight up, spinning rapidly.", repair: "" },
      { index: 2, spoken: "", on_screen_text: "?", shot: "Low Angle: Onion rises against the ceiling lights. Red trajectory line follows it.", repair: "" },
      { index: 3, spoken: "Damn. You needed those? Respect bro.", on_screen_text: "DAMN\nIT'S ALRIGHT ACTUALLY", shot: "Wide Shot: Chef catches the onion, looks disappointed, then laughs. Text 'DAMN' appears.", repair: "" },
      { index: 4, spoken: "Catch it, you keep it. Oh! Open it up.", on_screen_text: "CATCH IT\nAIRPODS", shot: "Medium Shot: Chef tosses a small, elegant blue box. Graphic shows a gold whisk inside.", repair: "" },
      { index: 5, spoken: "Brand new Whisk! Let's go!", on_screen_text: "OPEN IT UP X2\nBRAND NEW WHISK", shot: "Action Shot: Chef catches the box, opens it to reveal a gold-plated whisk, does a fist pump.", repair: "" },
    ],
  ],
  frames: keyed(6, (i) => `/f/b${i}.jpg`),
  scrubFrames: keyed(30, (i) => `/f/s${i}.jpg`),
  clips: keyed(6, (i) => `/f/c${i}.mp4`),
  sourceUrl: POST_URL,
};

const CARDS = [
  { blueprintVariant: 0, adaptedHook: "Catch this recipe card, save your week.", whoItsFor: "Busy professionals looking for easy, reliable meal solutions.", fraction: "8/10 stop" },
  { blueprintVariant: 1, adaptedHook: "If you catch this, it’s yours.", whoItsFor: "Home cooks who love quick, high-energy recipe reveals and tangible tool upgrades.", fraction: "7/10 stop" },
  { blueprintVariant: 2, adaptedHook: "Catch this ingredient, cook dinner tonight.", whoItsFor: "Viewers who enjoy surprise elements and fast-paced cooking hacks.", fraction: "6/10 stop" },
] as const;

/** The run's card for one version (the row's three cards differ only in these fields and `angle`). */
export function tomCard(variant: 0 | 1 | 2): RemixCardBlock["props"] {
  return {
    ...CARDS[variant],
    angle: "Borrow the throw, catch and reveal loop for a kitchen.",
    formatBorrowed: "Rapid repetition of a single action mechanic (throw/catch/reveal)",
    band: "Strong",
    model: "sim1-flash",
    provenance: "projected",
    blueprintId: TOM_BLUEPRINT_ID,
    scrollQuote: "Why is he throwing an onion? Wait, what's in the box?",
    coverUrl: "https://example.invalid/cover.jpg",
    proof: { views: 39800000, handle: "tom", coverUrl: "https://example.invalid/cover.jpg", fitLabel: null, videoUrl: POST_URL, archetype: null, multiplier: null, hookTemplate: null, baselineLabel: null },
    sourceDecode: {
      hookPattern: "The hook deploys a high-contrast visual stop using a green wrapped gift against a dark background, reinforced by bold text overlay 'IF YOU CATCH IT' to create immediate cognitive tension.",
      structure: "The structure utilizes rapid-fire repetition of the throw-catch-reveal loop, compressing two distinct outcomes (diapers then AirPods) into under 15 seconds to maintain high velocity.",
      theTurn: "The first turn occurs at the 4-second mark when the expectation of a valuable prize is subverted by the reveal of diapers, creating a humorous prediction error.",
      emotionalBeat: "The emotional trajectory moves from curiosity to amusement upon the diaper reveal, then spikes to excitement and validation with the AirPods catch.",
    },
    production: { shots: "Chef stands in a bright, clean kitchen. First throw is a raw yellow onion. Second throw is a small velvet pouch.", onScreenText: "IF YOU CATCH IT", setup: "Bright, even lighting (ring light).", edit: "Fast cuts between the throw, the catch, and the reveal." },
  };
}
