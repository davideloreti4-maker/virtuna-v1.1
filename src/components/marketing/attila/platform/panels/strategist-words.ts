/**
 * Her question under her video's result, and the app's answer: the tour's "Ask why they left" and the hero's window on
 * phones say the same. Plain strings with no client code, so a server component can draw them (strategist.tsx is a
 * client module). The answer names the largest group gone by the first drop, and a fix her video can show (owner
 * 2026-12-08: "the receipt" named nothing on screen).
 */
import { BY_SHARE, FIRST_GONE, NAME, SENTENCE, tc } from "../panel-kit";

/** The groups gone by the first drop (0:03), largest first. */
export const GONE = BY_SHARE.filter((g) => g.goneBy === FIRST_GONE).map((g) => g.name);
export const AT = tc(FIRST_GONE);
/** Her question, and the answer in two paragraphs (each sentence ends with a full stop). */
export const ASK = `Why did they scroll at ${AT}?`;
export const P1 = `A third left before any food was on screen. You say hello first, and ${GONE[0]} don’t wait.`;
export const P2 = "Open on the finished meals, and say hello after.";
export const LABEL = `A chat in the app, under the result of ${NAME}’s last video (${SENTENCE}). She asks why her viewers scrolled at ${AT}. The answer: a third left before any food was on screen, while she said hello, and ${GONE[0]} did not wait. It suggests opening on the finished meals.`;
