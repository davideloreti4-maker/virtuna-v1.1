/**
 * spoken-line.ts — is a stored `spoken_hook` a line somebody said, or a note about the video?
 *
 * `outlier_teardowns.spoken_hook` is meant to hold the video's spoken opening line. Measured on the
 * live library 2026-12-04: 72 of the 656 rows with a value (50 TikTok, 22 Instagram) held a note or
 * an unfilled template instead — "(None - inferred from caption)", "(none — infer from
 * caption/on-screen)", "(Inferred): …", "[No spoken dialogue]", "[Music Only]", "[No speech; text
 * written on screen: …]", "[Topic] Isn't Just About [Common Belief]…", "N/A (Visual and Text Hook)".
 * Every reader then printed it as the creator's words: Discover's cards, Home's carousel, and the
 * model prompts that call it "the real line".
 *
 * One rule, used by the extractor that writes the column, the corpus writer, and every reader.
 * Pure and import-free, so server code and client components share it.
 */

/** A fill-in slot or a note: any [...], {...} or <...> part. */
const SLOT = /\[[^\]]*\]|\{[^}]*\}|<[^>]*>/;
/** A whole line that only says there is none. */
const NO_LINE = /^(?:null|none|n\/a)$/i;
/** A note in round brackets at the start: "(None - …)", "(no spoken audio; …)", "(Inferred): …". */
const NOTE = /^\((?:none\b|no |inferred\b)/i;
/**
 * A note with no brackets (measured on Instagram rows 2026-12-04): "N/A (Visual and Text Hook)",
 * "No spoken hook; text overlay: …", "No spoken dialogue; visual and text hook only." The words must be
 * followed by a note's punctuation or the end, so speech that opens the same way ("No speech is needed
 * when…") is kept.
 */
const BARE_NOTE =
  /^(?:n\/a\b|no (?:spoken (?:hook|dialogue|audio|words|line)|speech|dialogue|audio)\s*(?:[;:(—–-]|\.?$))/i;

/**
 * The spoken line, or null when the value is not one. Whitespace collapsed and trimmed; null when it is
 * not a string, is empty, holds no letter, holds a slot, is only "null" / "none" / "n/a", or opens on a
 * note (in round brackets, or "N/A …" / "No spoken dialogue; …"). A line that opens on another bracketed
 * word ("(coughs) Was that a cough?") is real speech and is kept.
 */
export function spokenLine(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const line = value.replace(/\s+/g, " ").trim();
  if (!line) return null;
  if (!/\p{L}/u.test(line)) return null;
  if (SLOT.test(line)) return null;
  if (NO_LINE.test(line)) return null;
  if (NOTE.test(line)) return null;
  if (BARE_NOTE.test(line)) return null;
  return line;
}
