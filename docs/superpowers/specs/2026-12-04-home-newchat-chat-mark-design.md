# Home, New chat and the chat mark — refinement pass 1 (2026-12-04)

New look only (`NEXT_PUBLIC_NEW_LOOK`). Flag off renders exactly as before.
Owner rulings of 2026-12-04 (all four picked as recommended), from a live walk of Home, New chat and
a thread on the new look:

| # | Question | Ruling |
|---|----------|--------|
| 1 | Home: what happens to the six skill cards once the field is docked | **One chip row directly above the docked field** |
| 2 | Chat: what replaces the "▼ Attila" label | **Audience dots** — our own mark, animated while working, still under the latest answer |
| 3 | Home's "Money made $0 / $65k" card | **Folded into the line under the greeting** (still a link to Earn) |
| 4 | New chat's middle | **Starter prompts** — a heading, the skill chips, and per skill 2–3 one-tap starters |

Supersedes, for the new look: spec 2026-11-20 §4.4 (the label above each answer and its coral
mark), Earn rulings 18/24's *placement* of the money row (its data rules — `moneyOf` — are unchanged),
and spec 2026-11-23 §3's skill cards and Home's field-in-the-page.

## 1. Home

- The field is docked at the bottom of the screen, as on New chat and in a thread: a sticky dock on
  the page's own ground. Everything else (greeting, handle line, carousel, Recent) scrolls above it.
  When the content is shorter than the screen, the dock still sits at the bottom.
- The field is the thread's field (no Home variant), so it is the same object on every screen.
- The skill cards and the "More skills" line are gone. In their place, inside the dock, one row of
  chips directly above the field: Simulate · Hooks · Script · Remix · (Edit, where the editor is open)
  · More. On a phone the row scrolls sideways; it never wraps.
- The "/" menu opens above the field (it is at the bottom now).

## 2. Skill chips and starters (shared by Home and New chat)

- One component (`SkillChips`), the same chips on both screens. A chip arms its skill exactly as a
  card did (`onPickSkill`); Edit still opens the video picker inside the tap; More opens the More sheet.
- The armed skill's chip shows pressed (`aria-pressed`); tapping it again disarms (back to chat);
  tapping another switches. The chips stay on screen while a skill is armed (the cards used to
  vanish), and hide only while the "/" list is open.
- With a skill armed, its starters show next to the chips (above them in Home's dock; under them in
  New chat's middle). A starter either fills the field (text skills) or does the skill's first step:
  - Hooks / Script: 3 example topics; a tap puts the text in the field and focuses it.
  - Simulate: "Upload a video" (the picker) · "Paste a TikTok link" (focus).
  - Remix: "Paste a TikTok link" (focus); on Home also "Pick a proven video above" is implied by the
    carousel, so no extra row.
  - Edit: none (its chip already opens the picker).
  Nothing a starter does is paid: it fills or focuses; the creator still sends.

## 3. Money line

- No card. The handle line under the greeting reads `♪ @handle · $0 of $65k earned ›`; the money
  part is the link to Earn. No handle: the money part alone. `moneyOf` decides as before: loading →
  nothing yet (no space held: the line is one line either way); null → no money part; unread amount
  → "Goal $65k".

## 4. New chat

- Heading "What are we making?" (no sub-line). The skill chips under it, centered and wrapping.
  The starters of the armed skill under the chips. The field stays docked at the bottom.

## 5. The chat mark (audience dots)

- `AudienceMark`: a 7-dot cluster (one centre, six around), 14 px, in ink, never coral (accent
  dosage: monochrome). States:
  - `working`: the dots light in a staggered, non-circular order (a crowd reacting, not a
    spinner), 1.6 s cycle. Reduced motion: still, half lit.
  - `rest`: still, muted.
- The visible "Attila" label and its brand mark are removed from every answer. The turn keeps an
  `sr-only` `<h2>Attila</h2>` (heading navigation, the F-14 heading contract).
- Placement:
  - Before anything is known: `[working mark] Thinking`.
  - A named run's wait: the mark leads the status words, in the line and in a card outline's header.
  - The status words lose the light sweep (`.run-words` shimmer): plain secondary ink.
  - A plain answer streaming: the working mark under the streaming text.
  - Done: the resting mark under the latest answer only (the turn that takes the follow-up chips).
  - The thread's loading outline: the working mark where the label was.

## 6. Carousel fixes (found on the walk)

- A pick whose hook is a model placeholder ("(None - inferred from visual text overlay)") shows
  no hook text as a title; such a pick is dropped from the row.
- The views badge sits on a bottom scrim so a burned-in caption never collides with it.

## Verification

tsc, the touched test files, the design-token guard, and a signed-in look at Home, New chat and
/dev/answers wait states at 430×932 and 1440×900, light and dark.
