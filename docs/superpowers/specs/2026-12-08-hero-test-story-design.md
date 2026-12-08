# The hero's window on phones: the test story (B1.2)

**Status:** approved by the owner 2026-12-08 ("Yes, that's even better. Go for a final review and then start the
building."). Sketch: canvas https://claude.ai/artifact/QEGbfdUswnCJz5Pxysh42d, artboard "B1.2".
**Scope:** the hero's window and its caption on phones (under 960 px), and the button under the window. The desktop
window (from 960 px) keeps today's film. Nothing under the hero changes, apart from two shared sentences (§5).

## 1. Why

- **The window is empty on iPhones.** The owner's iPhone shows the frame and "Example account" and nothing inside
  (2026-12-07); Chromium at the same 414 × 896 draws it whole. The traffic is TikTok's and Instagram's in-app browsers,
  which on iOS are WebKit. Suspect: `.hf-win`'s `transform: scale(tan(atan2(100cqw, …)))`. Not proven: this machine's
  Playwright has no matching WebKit.
- **Even when drawn it undersells.** The app's phone page shrunk to two thirds (15 px app text at 10 px), 560 px of
  dense screen, and it stops at the problem.
- **Owner rulings in the sketch rounds (2026-12-07/08):** only screens that are really in the app (B2's subtitles and
  landing-only layout were rejected for that); the result, then the fix; phone first.

## 2. What the visitor sees (phones)

Caption over the window (`#clone`, unchanged place and spacing):

- **"Your audience, cloned."** (unchanged) and under it **"Test your video on them before you post."** (was "By a
  model trained on 10 million viral videos."; the hero headline already carries the dataset). Same words from 960 px.

The window: one rounded window (radius 20, `#191919`, the 10% hairline), full width inside the hero's gutters,
**584 px tall**, the app at 1:1 (no scaling). Two real screens of the app, in turn, on an 11.2 s loop (retimed 2026-12-08 by the owner: the result page holds 1.2 s longer on 670, the finished chat stands 2.6 s instead of 4.2 s; `story-script.ts` is the source):

| s | Screen | What happens |
|---|---|---|
| 1.5–3.0 | Result page (`/simulation/[id]`, phone) | Her video plays from 0:01.5 (revised 2026-12-08, §8). "N of 1,000 still watching" falls 995 → 990 → 670; the playhead and its readout ("70% · 0:03") move; the 0:02–0:03 band lights; "A third leave by 0:03." lights at 0:02. The video holds at exactly 0:03 (670: a third gone). |
| 3.0–4.4 | Result page | Holds on 670 (time to read it). |
| 4.4–4.75 | Result page | Back (‹) is pressed. |
| 4.7–5.1 | → Chat | The app's back move: the page slides right, the thread slides in from the left. |
| 5.3–6.0 | Chat ("My last video") | Her question types into the field: "Why did they scroll at 0:03?"; send is pressed. |
| 6.0–6.2 | Chat | Her bubble lands. |
| 6.4–7.9 | Chat | The answer types out: "A third left before any food was on screen. You say hello first, and Fast scrollers don't wait." then **"Open on the finished meals, and say hello after."** |
| 8.0–8.3 | Chat | The next-step chips: Give me ideas · Write hooks · Draft a script. |
| 8.3–10.6 | Chat | Holds. |
| 10.6–11.2 | | Fades out, and in again on the result page at 0:01.5. |

**Screen 1, the result page:** the band (‹ · "Video · 0:29" · compose), then the first card: her video (120 × 213,
radius 12), the count (30 px number, 15 px words), the line (70 tall, the named scene banded, the playhead and its
readout chip), "0:00 · 0:29"; under the card the moment row (her 0:02 frame 54 × 96, "A third leave by 0:03.", "She
says hello and explains the week before any food shows on screen.").

**Screen 2, the chat:** the band (the drawer opener · "My last video"), the thread anchored to its bottom (as a chat
is): her video's tile, the video card (the landing's `VideoCard`: the dotted gauge "46% watch to the end", the small
line, "A third leave by 0:03.", Open simulation), then her bubble, the answer and the chips (`Tail`); the field at the
bottom (the landing's `Field`: Reply…, +, Skills, Audience: @nia-preps-daily, send). Screen 2's parts are the tour's
own (`platform/panels/chat.tsx`), so they stay the app's.

Under the window: "Example account" (right), then **the page's main button** ("Try Attila for $1", `StartLink`
variant `ink`, full width on phones).

## 3. Final review (2026-12-08), and what it changed

1. **The $1 button under the window.** The floating bar hides while the window is on screen (`float-start.tsx`
   BLOCKERS). The sticky header's small "Try Attila for $1" does stay visible (the sketch rounds said "nothing to tap":
   overstated), but the fix needs a thumb-sized button right after it. The new button carries `data-start-main`, so
   the bar stays hidden over it.
2. **Before posting, on clones** must be said: the count and the line alone read as TikTok's own analytics of a posted
   video. The caption's line says it.
3. **One number story:** the video holds at 0:03 exactly (670), never 0:03.5 (648), so the count agrees with "a third".
4. **"Fast scrollers", not "four groups":** a first-time visitor does not know the app's groups. The fix names what her
   video shows (finished meals); "Open on the receipt" named nothing on screen.
5. **The 664-tall in-app screen:** 664 − 56 (sticky header) = 608 ≥ 584, so the whole window fits under the header with
   24 px to spare. The button under it is one short scroll away at 664, on screen at 844.
6. **Starts where the visitor arrives:** the clock starts at 0:01.5 (`STORY.start`) when the window comes into view,
   pauses off screen and with the page's pause control (`pause.ts`), and starts again from 0:01.5 when the window comes
   back after leaving the screen, so a visitor never joins halfway. Reduced motion: the last frame (the chat with the fix), nothing moving.
7. **First-screen speed:** the clip (`creator.mp4`, 613 KB) is not fetched until the window is within one screen; the
   pictures are `loading="lazy"`. The hero's LCP stays the headline.
8. **Low Power Mode** (iOS blocks autoplay): `play()` rejects, her first frame stays, the count and the line still run.
   Never an empty window: the server draws screen 1 whole, at the hold (0:03, 670, the band and the moment lit).
9. **Narrow phones:** fluid width; checked at 344, 360, 390, 430 (no sideways overflow, nothing clipped that should
   show) and at 390 × 664.

## 4. Desktop (from 960 px)

Unchanged: today's wide window (1000 px, the film). The phone window is `display: none` there and loads nothing.
**To check:** desktop Safari may be empty for the same reason as the iPhone. If WebKit draws it empty, the scale moves
from `tan(atan2(…))` to a measured `--fx-s` (ResizeObserver on the stage), still no tilt or slide.

## 5. Shared words

`platform/panels/strategist.tsx` `P1`, `P2` are the answer for both the hero and the tour's "Ask why they left":

- `P1`: "A third left before any food was on screen. You say hello first, and Fast scrollers don't wait." (the largest
  group gone by 0:03, `GONE[0]` from `sample.ts` by share, not typed)
- `P2`: "Open on the finished meals, and say hello after."

The tour then says the same. Its first and third chapters now repeat the hero; that is the next section's work (the
page under the hero is rebuilt piece by piece), not this one's.

## 6. Build

- `hero/story-script.ts` (pure): the beats above as data, `storyAt(t)` → every value the screens show at moment `t`
  (count, readout, playhead x, band and moment light, back pressed, slide, typed question, bubble, answer text, chips,
  fade). Reuses `film-script.ts` (`at`, `fmt`, `tcode`) and `sample.ts`.
- `hero/story.tsx`: the window's markup (server-rendered at the hold, `STORY_HOLD`), screen 1 in `hero/story.module.css`, screen 2 from
  `chat.tsx` parts inside `app.module.css`'s `.app`. `role="img"` with a label that tells the story; the inside
  `aria-hidden`.
- `hero/story-player.tsx` (client) + `hero/story-engine.ts`: one rAF clock, in view / pause / reduced motion; writes
  `storyAt(t)` to the nodes (no React render per frame), plays and holds the clip.
- `hero.tsx`: the caption's line; under 960 px the story window and the main button; from 960 px the film as today.
  `[data-film-window]` on the visible window (the float bar and the tests key on it).
- Screen 2's thread (`hero/story-chat.tsx`) is drawn in the browser once the window is a screen away: as server markup
  it was 9 kB sent twice (HTML and the page's data) and cost the first paint ~40 ms on the slow-phone test (2.00 s against
  the 2.0 s bar). The server draws screen 1 and screen 2's band; the hero stays under its 48 kB markup budget.
- The film's phone layout (`.hf-p`, `FILM.phone`, ~6.7 kB) is drawn nowhere now. Removing it touches about 50 film test
  references, so it is the next cleanup, not this build; its phone e2e tests are skipped until then.

## 7. Tests and checks

- Unit: `storyAt` (670 at 3.0 and after; the fix whole by 6.7; the loop's ends), the markup's words, the shared
  answer (strategist tests move to the new words), the caption line.
- e2e (`landing-attila.spec.ts`), phone sizes: the window is drawn at first paint (text and pictures inside, never an
  empty box), the count reads 670 once the clip holds, the fix shows, the main button sits under the window, no
  sideways overflow at 344/360/390/430, the window fits 608 at 390 × 664. Desktop film tests stay.
- **WebKit** (the reason for all this): the phone checks above in Playwright's WebKit, and a desktop look at 1440.
  Needs the owner's OK for Playwright's WebKit download (`webkit-mac-15-arm64.zip`, 76 MB, cdn.playwright.dev).
- tsc, the landing unit suite, `next build`, the e2e on a prod build; a look in a real browser at 390 and 1440.
- No merge until the owner says so.

## 8. Revision 2026-12-08: the app-window audit (owner: "Yes, add them")

An audit of every app window on the page (page-sketch canvas, board "Windows") found two hero problems; both are fixed
in PR #683.

1. **The desktop film showed a screen the app no longer has.** Its switch read "Brain · Engagement · Audience" and a
   3 s beat opened the Brain tab. The app's switch is **Audience · Engagement** (`result/panel-switch.tsx`; the owner
   folded the Brain page into Engagement on 2026-12-07). The film now draws Audience · Engagement with Audience on, and
   its loop is rest 1.4 → the video plays 4.5 → the end 1.1 (7 s) on both layouts. The Brain panel, its signals, its
   CSS and its two renders (`public/landing/hf-brain-*.webp`, owner OK to delete) are gone.
2. **The phone story's first frame told no story.** The server drew 0:00: 1,000 of 1,000 still watching, the moment
   dimmed; the drop only came about 3 s after the window was in view. Now:
   - the server draws **the hold** (`STORY_HOLD` = `storyAt(3)`): 670 still watching, the 0:02–0:03 band lit, the
     moment lit, the tile showing the clip's 0:02 frame (`clip-f2.webp`, the scene the hold is in). A first glance, and
     a page without scripts, get the point;
   - each play starts at **0:01.5** (`STORY.start`): the clip at 0:01.5 and the count at the line's own 995, falling
     to 670 by 0:03; each loop comes round to 0:01.5 (`storyTime`), and a window that comes back after leaving starts
     there again;
   - reduced motion still holds the last frame (the chat with the fix).

Not in this revision (owner has not decided): removing the tour and the band's cards. Found in the audit's wake: the
tour's scroll panel (`platform/panels/scroll.tsx` `Tabs`) still draws "Brain · Engagement · Audience".
