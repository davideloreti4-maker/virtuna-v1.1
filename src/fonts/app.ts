/**
 * App typefaces — Inter (chrome) and Newsreader (voice moments), self-hosted. The root layout
 * imports this module for its side effects; nothing reads the exports.
 *
 * WHY LOCAL. These used to come from next/font/google, which fetches from Google Fonts during
 * `next build`. On Vercel that fetch failed in 2 of 5 production builds on 2026-12-07 (and once
 * on 12-06); a failed production build leaves the previous deployment serving, so a merge looked
 * shipped while it was not. The files are now committed and the build never leaves the repo.
 *
 * WHAT IS IDENTICAL. The woff2 files are the bytes production served from next/font/google on
 * 2026-12-07, split by Google's unicode-range subsets. The family names stay "Inter" and
 * "Newsreader", the CSS variables keep their values (`--font-inter: "Inter", "Inter Fallback"`),
 * the fallback faces keep the metrics next/font/google computed, and only the latin files are
 * preloaded, as before.
 *
 * HOW IT SPLITS.
 * - Here (and ./landing.ts): the latin subset of each family, the one file per style that is
 *   preloaded. Only next/font emits the preload, so these faces must come from it.
 * - ./fonts.css, for all four families: every other subset (downloaded only when the page holds a
 *   character in its unicode-range), the fallback faces, and the CSS variables. next/font/local
 *   cannot express these: it puts one `declarations` list on every file of a call, so a call
 *   carries one unicode-range; it derives fallback metrics from the file, which differ from
 *   Google's (JetBrains Mono's size-adjust would be 131.49% instead of 134.59%); and under
 *   Turbopack its `.variable` / `.className` name the family after the JS const ("inter"), not
 *   the declared font-family. So do not use `inter.variable` or `inter.className`.
 * next/font requires literal arguments, which is why the latin range is written out per call.
 *
 * Licences: SIL Open Font License 1.1 — ./inter/OFL.txt, ./newsreader/OFL.txt.
 */
import localFont from "next/font/local";
import "./fonts.css";

export const inter = localFont({
  src: "./inter/latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Inter" },
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

// [UAT] serif typeface — Newsreader (Frame A); may swap to Source Serif 4 at THEME-06.
// Voice moments ONLY (hero headline); 400 + italic. --font-serif resolves to it via globals.css.
export const newsreader = localFont({
  src: [
    { path: "./newsreader/latin.woff2", weight: "400", style: "normal" },
    { path: "./newsreader/latin-italic.woff2", weight: "400", style: "italic" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-family", value: "Newsreader" },
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
