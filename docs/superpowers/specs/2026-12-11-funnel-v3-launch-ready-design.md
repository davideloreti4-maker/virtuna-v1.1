# Funnel v3, launch-ready design pass (2026-12-11)

The owner's feedback of 2026-12-11 (F1–F8 in `docs/HANDOFF-2026-12-11-funnel-v3-launch-ready.md`), reviewed through UI,
UX and a cold TikTok/Instagram visitor's eyes, and decided here without asking him (his instruction). Before screens:
`.scratch/funnel-v3-screens/before-2026-12-11/`.

Rules that bound every decision: new look, monochrome, Phosphor icons at the app's sizes; plain words, no em dashes, no
arrows in buttons; real proof only; no new step on the default path; flag off renders as before.

## Before paying

**F1. Icons.**
- Goal cards: a 40 px sunken tile at the left with `TrendUp` (More views) / `Handbag` (More sales), the tiles the locked
  screen's "Set up for you" rows already use. *Why:* the goal then looks the same on both screens. "More sales" now
  reads "Turn viewers into buyers." so both cards are one line under the title at 390.
- Platform switch: `TiktokLogo` / `InstagramLogo` (16 px, fill) before each label, in the segment's text colour.
  *Why:* the logos are read faster than the words; monochrome keeps the accent rule.

**F2. "Read only. Attila never posts for you."** Removed everywhere (word, render, tests). *Why:* the owner's call; it
also raised a worry nobody had.

**F3. The locked screen's button.**
- "Build my audience". *Why:* it finishes the headline ("Your audience is ready to build"), and the price stops being the
  button's first impression.
- The line under it says the price once, first: "$1 for 3 days, then $49/mo. Cancel anytime." (the chosen plan's price).
  *Why:* the price is clear before the sheet, and not in the button.
- A refused trial keeps "Get Creator for $49/mo": that button is a real price with no trial. Its line loses the em dash.
- The abandoned mail's button is "Build my audience"; its lines already carry "$1 for 3 days".
- Checkout step 1's button stays "Continue". *Why:* it opens the card step and does not start anything; "Start my trial"
  there would promise what the next step does. The card step's title stays "Start your trial", and Whop's own button
  takes the payment (spec D1).

**F4. A plan choice.** Not a page. Step 1's third timeline row names the plan ("Creator, $49/mo") with a quiet "Change"
at its right. Tapped, the row opens the three plans in place (name, usage, price; the current one checked); a pick
closes it, keeps the pick (`writePickedPlan`), and prepares a new checkout for that plan (`renewCheckout`).
*Why:* no step and no tap is added on the default path (most cold traffic comes from the hero, Creator); the landing's
plan cards already sell the choice; a plan page before the card would put $399 in front of a $1 visitor. Everything
downstream follows the checkout's plan already: Whop's plan → the webhook's tier → the reminder mail (it reads the
tier); the "already paying" guard does not depend on the plan. The locked screen's line reads the prepared plan, so it
follows too.

**F7. Proof on the checkout.** One compact case card in step 1, between the timeline and the email: the two real
stills small, "Same hook. Posted twice.", then "2M views, then 604." and "@meals.with.sierra on TikTok" (each one line
at 390, built from the landing's data). No rating, review or count. *Why:* it is the only real case (her public posts, her OK given 2026-12-09), the same one the landing and the
locked screen show. It claims nothing about Attila's read: Attila's own numbers for this pair are illustrative.

**F8, before paying.**
- Header: two segments for the two questions; the locked screen shows only Back. *Why:* "2 quick questions" over three
  segments was a miscount.
- Account step: the echo card goes. A pasted profile link becomes the handle in the field and sets the switch. *Why:*
  the field and the switch already say what the card repeated; the card only helped a pasted link, which is now
  shown as its handle.
- Each screen and each sheet step fades in (200 ms, `motion-safe`). *Why:* the owner felt the steps jump.
- The trial timeline's lines are shortened to one line where they can be, so the case card fits on a 390×844 phone
  without pushing the email under the fold.

## After paying

**F5. The toasts.**
- "Trial started · $1 paid": removed. *Why:* the status line says the trial is starting and then building; Whop sends
  the receipt.
- "Your simulated audience is ready · View": removed. *Why:* the first Test starts by itself when the audience is
  ready, so "ready" is a step on the way to the result, and Home's ring and status line already show it.
- "Your first result is in": only when this tab saw the result arrive and the buyer is not on Home at that moment,
  with "View" (opens the result). On Home the card turns into the result, which says it; a result already in when a
  page loads says nothing (Home's card shows it). *Why:* one quiet notice, only where nothing else says it.
- The app's toast on a phone sits under the top bar, never over Menu / New chat (every toast, new look only). *Why:*
  the owner's open item; a toast covered both buttons for 5 s.
- The toast's own look stays the app's (one toast look in the app); its redesign is the popup-polish lane's step 3.

**F6. The build sheet.**
- Building: the title, the ring smaller with the face in it, the current step in words with its count ("Watching your
  videos", "Step 2 of 3 · 12 videos read"), then "About two minutes. It keeps going if you close Attila." (+ "We'll
  email you when it's ready." for a buyer with an address). One button, "Look around". *Why:* one progress, the step,
  and how long, which the app already says elsewhere ("About two minutes").
- Ready: the same layout as building: the ring full with the face in it, "1,000 simulated viewers" in bold where the
  step was, then one line on what it was built from ("Built from 12 of your videos." / "Built from your niche."), plus
  the first Test's state only while it runs; one action ("See your first result" once it is in, else "Done"). *Why:* the
  title, the line and the button had said "result is in" three times; the figure inside a 176 ring crowded the dots.
- No three-step checklist and no "From your videos · 12 read" card: the count is in the words.
- Stopped (thin / failed / not started): a short title, the reason as a line under it, "Done". The fix stays on Home's
  card, right behind the sheet.
- The face ring of a thin or failed build is all pale, not three lit arcs (owner's open item).

**F8, after paying.**
- "Test a video you haven't posted" shows only once the first result is in. *Why:* before that it is a second promise
  next to the first; the field's + still takes a video at any time.
- A thin niche's second button is "Add your account instead" (the niche card's words), not "Use a different @" (owner's
  open item).
- The card for a video of theirs ("Your first video" + "Choose a video"): the button goes under the words, full
  width, so no line wraps at 390; "We couldn't test / find your latest post." keep only their first sentence (the
  button says the rest).
- A 375×667 phone: the result and building states fit with the skills card whole (the upload row hides when the room is
  short). Under the niche card or the inline account step the skills card is left out when it cannot fit whole: a
  task card with a cut menu under it is worse than the task alone.

## Verification

Unit tests of every touched file, tsc, `next build`; both funnel e2e specs with their copy and shots updated; new
overview sheets; the flag-off look; one e2e build with `NEXT_PUBLIC_CONCEPT_V8` unset (production's flags).
