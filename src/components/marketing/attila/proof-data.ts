/** Real creators only, with their permission. Empty = the proof section is not on the page (spec §3, row 6). */
export type ProofEntry = { name: string; handle: string; platform: "TikTok" | "Instagram"; quote: string; before: string; after: string; measure: string; photo: string };
export const PROOF: readonly ProofEntry[] = [];
