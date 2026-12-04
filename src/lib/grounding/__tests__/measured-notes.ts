/**
 * Notes stored in `outlier_teardowns.spoken_hook` in place of a spoken line, as measured on the live
 * library 2026-12-04 (49 of 305 TikTok rows with status extracted/watched). The ellipses in the
 * measurement are filled with plausible tails; the opening of each is verbatim.
 */
export const MEASURED_NOTES = [
  "(None - inferred from caption)",
  "(none — infer from caption/on-screen)",
  "(Inferred): You're losing followers because of this",
  "[No spoken dialogue]",
  "[Music Only]",
  "[No speech; text written on screen: 3 signs you're burnt out]",
  "[Topic] Isn't Just About [Common Belief], It's About [Hidden Truth]",
  // Instagram rows, same scan: notes with no brackets at all.
  "N/A (Visual and Text Hook)",
  "No spoken hook; text overlay: '2 ways to style your top THIS THAT'",
  "No spoken dialogue; visual and text hook only.",
] as const;

/** Real opening lines, including ones that only look close to a note. Every one must survive. */
export const REAL_LINES = [
  "Stop buying protein bars.",
  "None of this matters if you skip the warm-up",
  "(coughs) Was that a cough?",
  "(Bat hits ball) I'm gonna pop some tags, only got twenty dollars in my pocket.",
  "No one tells you this about freelancing",
  "No speech is needed when the results speak for themselves",
  "No audio, no problem: here's how I edit",
  "No dialogue? Watch what happens next",
] as const;
