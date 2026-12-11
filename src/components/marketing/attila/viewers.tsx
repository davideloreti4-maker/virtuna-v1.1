import { WindowSection } from "./steal/steal";
import { NAME } from "./platform/panel-kit";
import { WORDS } from "./words";

/** The window's words for a screen reader: the page, then who they are. */
function label() {
  return `${NAME}’s audience in Attila: 1,000 simulated viewers in ten groups, built from her account. The page scrolls to who they are, each group in its own words.`;
}

/** Section 2: who the 1,000 are, on the app's Audience page: the ring, then "Who they are". */
export function Viewers() {
  const w = WORDS.viewers;
  return <WindowSection id="viewers" which="viewers" title={w.title} titleEnd={w.titleEnd} lede={w.lede} label={label()} />;
}
