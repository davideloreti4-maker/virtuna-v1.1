import { WindowSection } from "./steal/steal";
import { sheetOf, OPEN } from "./platform/panels/audience-engine";
import { NAME } from "./platform/panel-kit";
import { WORDS } from "./words";

/** The window's words for a screen reader: the page, then the group whose sheet comes up. */
function label() {
  const open = sheetOf(OPEN);
  return `${NAME}’s audience in Attila: 1,000 simulated viewers in ten groups, built from her account. The group ${open.name} opens: ${open.count}. ${open.quote}`;
}

/** Section 2: who the 1,000 are, on the app's Audience page; one group's sheet comes up in its own words. */
export function Viewers() {
  const w = WORDS.viewers;
  return <WindowSection id="viewers" which="viewers" title={w.title} titleEnd={w.titleEnd} caption={w.caption} label={label()} ink />;
}
