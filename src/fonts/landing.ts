/**
 * Landing typefaces — Schibsted Grotesk (display) and JetBrains Mono (data), self-hosted.
 * Imported by the (landing) layout alone, for its side effects. Same scheme as ./app.ts (read its
 * header): the latin subset here; the other subsets, the fallback faces and the `.lp`-scoped CSS
 * variables in ./fonts.css; bytes and metrics copied from production's next/font/google output.
 *
 * Both are variable fonts served as one file per subset; Google declared that file once per
 * requested weight, so the `src` lists repeat it per weight to keep the same weight matching.
 *
 * Licences: SIL Open Font License 1.1 — ./schibsted-grotesk/OFL.txt, ./jetbrains-mono/OFL.txt.
 */
import localFont from "next/font/local";

/** Display face — editorial grotesque. Confident at 76px, and not Inter. */
export const schibsted = localFont({
  src: [
    { path: "./schibsted-grotesk/latin.woff2", weight: "400", style: "normal" },
    { path: "./schibsted-grotesk/latin.woff2", weight: "500", style: "normal" },
    { path: "./schibsted-grotesk/latin.woff2", weight: "600", style: "normal" },
    { path: "./schibsted-grotesk/latin.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Schibsted Grotesk" },
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

/** Data face — figures, eyebrows, slot labels. The instrument's own voice. */
export const jetbrains = localFont({
  src: [
    { path: "./jetbrains-mono/latin.woff2", weight: "400", style: "normal" },
    { path: "./jetbrains-mono/latin.woff2", weight: "500", style: "normal" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "JetBrains Mono" },
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
