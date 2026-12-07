/**
 * turn-text.ts — what a question's own text says about its turn (moved from `user-turn.tsx` so a pure module
 * can read it: chat regenerate and edit §6.2).
 */

/** A video file's name and nothing else ("take 3.mp4"): what a turn without words is stored as. */
const FILE_NAME = /^[^\n/\\]{1,200}\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i;
export const isVideoFileName = (text: string) => FILE_NAME.test(text.trim());

/**
 * A turn whose text is a link (a Simulate run from a TikTok link): the bubble is the link, and no
 * tile, live or reloaded, so the turn reads the same before and after a reload. A file name never
 * holds a "/", so a file turn is never taken for one.
 */
const LINK = /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}\/\S*$/i;
export const isLinkTurn = (text: string) => LINK.test(text.trim());
