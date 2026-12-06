/**
 * What Discover draws over a video's cover: the shade at the card's bottom, the multiple's pill, and
 * the words on them. A cover is a photo, light or dark, whatever the theme, so these do not follow the
 * theme: they are fixed here, in the one file of this folder allowed colour literals (as Earn's share
 * card keeps its own in `SHARE_LOOK`), and the parts take them from here as inline styles.
 *
 * The shade carries the words: white on 82% black at the card's foot, and still 62% halfway up the
 * shade, where a card's two-line spoken line starts, so it reads on any photo (a burned-in white
 * caption under it included) and on the neutral tile of a cover that did not load.
 *
 * Measured 2026-12-05 (390 phone, Discover's grid): the line's top sits 65 of the shade's 151 up
 * (43%). With one straight fade from 82% to clear it was 47% black there, and white over a white
 * caption came to 3.6:1, under the 4.5:1 body text needs ("Mabenta sa school!" unreadable, a
 * spoken line doubled by the video's own caption). Held at 62% to the half: 65% there, 6.9:1.
 */
export const COVER_LOOK = {
  /** The words over a cover: the line. */
  ink: "#ffffff",
  /** The meta line under it. */
  inkSoft: "rgba(255, 255, 255, 0.74)",
  /** The multiple's pill at the top left. */
  badge: "rgba(20, 20, 19, 0.62)",
  /** The shade from the card's foot up: dark at the bottom, still dark halfway up, clear at the top. */
  shadeFrom: "rgba(0, 0, 0, 0.82)",
  shadeHalf: "rgba(0, 0, 0, 0.62)",
  shadeTo: "rgba(0, 0, 0, 0)",
} as const;

/** The shade's height, from the foot: the line and the meta sit inside it. */
export const SHADE_HEIGHT = "58%";

/** The shade as a background: it holds most of its darkness over its lower half, where the words are. */
export const SHADE_BACKGROUND = `linear-gradient(to top, ${COVER_LOOK.shadeFrom} 0%, ${COVER_LOOK.shadeHalf} 50%, ${COVER_LOOK.shadeTo} 100%)`;
