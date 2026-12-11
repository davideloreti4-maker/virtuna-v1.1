# Numen Design System — CURRENT (flat-warm charcoal)

> **Single source of truth for design.** Authored 2026-06-22 from the only authoritative
> runtime source: `src/app/globals.css` (`@theme` block, `:42–233`).
>
> ⚠️ **Every other design doc is STALE** and describes the *retired* Raycast/coral/glass
> system. Do NOT trust them: `CLAUDE.md` "Raycast Design Language Rules", `BRAND-BIBLE.md`,
> `docs/tokens.md`, `docs/components.md`, `docs/design-specs.json`, `docs/usage-guidelines.md`,
> `docs/motion-guidelines.md`, `docs/brand/`. They predate the v5.0/v6.0 migration.
> **`globals.css` + this file are the only current references.**

## The system in one line
Flat-warm **charcoal** surfaces + **cream** text + a **coral-red accent used sparingly** +
**matte** depth (no glass gradients, no glow, no white inset-shine). Primary actions are
**neutral cream**, not accent. Inter for all chrome; serif **only** for voice-moments
(greeting/hero). The old cold-black `#07080a` Raycast glass system is dead. The de-Claude
break is the **near-zero dosage**, not the hue — as of **2026-07-07** the accent is
**coral-red `#FF6363`**. (Hue history: terracotta `#d97757` → signal-red `#e23b2d` trialed and
reverted → coral-red `#FF6363`. The dosage rule survived every change.) See
**"Accent dosage (LOCKED)"** below.

⚠️ `--color-coral-*` and `--color-signal-*` are **dead layer-1 primitives** — 1 file each.
The live accent is `--color-accent` (31 files). Their inline comments still claim to be the
brand accent; they are not.

## Tokens (real values — `globals.css`)

### Color
> 🔒 **This table is verified against `globals.css` by `src/app/__tests__/design-token-drift.test.ts`.**
> Do not hand-edit a value here — change `globals.css` and the guard will tell you what to update.
> (Corrected 2026-08-07: five rows had drifted — bg, sidebar, composer, chip and the accent hue.)

| Role | Token | Value |
|---|---|---|
| App background | `--color-background` / `--color-charcoal-app` | `#1f1f1e` |
| Chrome (both rails) | `--color-chrome` | `#1a1a19` |
| Sidebar | `--color-charcoal-sidebar` | `#2c2c2b` (aliases `--color-charcoal-chip`) |
| Composer surface | `--color-charcoal-composer` | `#1a1a19` |
| Chip / lifted | `--color-charcoal-chip` | `#2c2c2b` |
| In-thread result card | `--color-charcoal-thread` | `#252524` |
| Primary text | `--color-cream-primary` | `#ece7de` (**never `#fff`**) |
| Secondary text | `--color-cream-secondary` | `#c2bdb4` |
| Muted text | `--color-cream-muted` | `#8a857c` |
| Accent (solid) | `--color-accent` | `#FF6363` coral-red (**not legacy `#FF7F50`, not terracotta `#d97757`**) |
| Accent (text/icon) | `--color-accent-text` | `#ff8080` — legible on dark |
| Accent soft (tint bg) | `--color-accent-soft` | `rgba(255, 99, 99, 0.16)` |
| Accent foreground | `--color-accent-foreground` | `#2a1212` (dark glyph on solid accent) |
| **Primary action** | `--color-action` | `#ece7de` cream — buttons/send are NEUTRAL, not accent |
| Action foreground | `--color-action-foreground` | `#1c1b19` (dark glyph on cream) |

### Border / depth
- Borders: `rgba(255,255,255,0.06)`, hover `rgba(255,255,255,0.1)`. (6% / 10% — unchanged from before.)
- **Matte, not glass.** Glass 137° gradients, radial halos, white inset-shine, coral glow are all **REMOVED** and stay banned.
- **Depth is a soft DARK drop-shadow — never light, never glow.** This is the one lever the Hybrid elevation pass added (2026-07-05): cards are no longer flat, but the depth is monochrome (black-alpha drops with a vertical offset), so near-zero accent is untouched. The distinction the guard enforces: a matte drop has a **non-zero Y offset** (`0 10px 26px …`); a banned glow is a **zero-offset halo** (`0 0 Npx`).

### Matte depth scale (Hybrid elevation — LOCKED 2026-07-05)
A three-step resting/interactive scale plus the pre-existing float, all soft dark drops:

| Token | Value | Use |
|---|---|---|
| `--shadow-rest` | `0 1px 2px rgba(0,0,0,.28)` | Card **floor** — resting elevation on every elevated card |
| `--shadow-lift` | `0 10px 26px -8px rgba(0,0,0,.5)` | **Hover raise** — tight matte; negative spread keeps it under the card, no bloom |
| `--shadow-press` | `0 2px 6px rgba(0,0,0,.3)` | **Press settle** — collapses back toward the floor |
| `--shadow-float` | `0 10px 30px rgba(0,0,0,.35)` | Genuinely **floating** chrome only (composer, popovers) — unchanged |

**Consume via utilities, don't hand-roll the shadows:**
- `.elev-rest` — resting floor only, for elevated-but-**static** cards (stat tiles, calendar day cells).
- `.elev-lift` — **interactive** cards: floor at rest → −1px lift + `--shadow-lift` on hover → settle + `--shadow-press` on `:active`. Ships the shared 150ms transition (see Motion).

Pair `.elev-lift` with colour feedback in Tailwind (`hover:border-white/[0.10] hover:bg-white/[0.03]`) — the utility's transition animates those props too, so surfaces get smooth feedback for free. Depth stays monochrome; the hover **border/bg brighten is neutral white-alpha, never accent**.

- **Thread cards stay FLAT (owner-decided 2026-07-12).** In-thread skill cards (`bg-surface-sunken`
  generate frames + `bg-transparent` read frames) deliberately take **no** `.elev-rest`/`.elev-lift`.
  Evidence from side-by-side mocks on `/dev/cards`: `--shadow-rest`/`--shadow-lift` are imperceptible
  on `#1a1a19`-on-`#262624` (dark-on-dark), and a tonal lift fights the thread's carved-in grammar —
  the cards' depth already comes from **nested tone zones** (page → sunken card → darker proof unit).
  `.elev-lift` also implies whole-card clickability, which thread cards don't have. Don't re-open
  without new evidence.

### Motion
Motion is **calm and physical** — short, eased, purposeful; it confirms an action or reveals content, never decorates. Reduced-motion is a first-class state: every animation has a `prefers-reduced-motion: reduce` branch that snaps to rest.

**Tokens (`globals.css` `@theme`):**
- Durations: `--duration-fast: 150ms` (hover/press feedback), `--duration-normal: 200ms` (state changes), `--duration-slow: 300ms` (larger transitions).
- Easings: `--ease-out` (`cubic-bezier(0.215,0.61,0.355,1)` — the default for entrances/lifts), `--ease-out-quart`, `--ease-in-out`, `--ease-spring` (reserve for the rare sanctioned bounce, e.g. a liveness badge-pop).

**The interaction patterns:**
- **Hover-lift / press-settle** — `.elev-lift` (above). 150ms `--ease-out`; lift −1px, settle to 0. This is the standard for any clickable card.
- **Entrance** — `.rv-in` (`juno-fade-up`, 0.55s): staggered fade-up on first paint. The shared surface reveal; stagger children, not the sticky container.
- **Liveness** — `constell-dot` breathe / `badge-pop` (the one sanctioned accent-fill, a genuine liveness event only). Motion + tone, never coral chrome.

**Rules:** never animate `width`/`height`/`top`/`left` (layout thrash) — use `transform`/`opacity`/`box-shadow`. No infinite non-liveness loops. No bounce except `--ease-spring` on a real liveness moment. Every hover/entrance must degrade under reduced-motion.

### Surface sectioning (zones)
Group a surface's content into discrete **matte tone-zones** — NOT a diffuse background glow.
(The `SURFACE_RADIAL_BG` top-glow was retired from `/start` in the elevation pass: a faint
radial reads as low-fidelity, not premium. Prefer discrete zones.) A zone is a subtle
lighter-charcoal panel that chunks a section's cards:
- **Fill:** a hair lighter than the page bg — `#252320` over the `#1f1f1e` app bg (~1 tone-step).
- **Shape:** `rounded-2xl`, generous padding (`px-4 py-4`), **no border, no shadow.** The tone +
  padding do the grouping; the inner cards keep their own borders + `.elev-*` depth and pop
  against the zone (avoids the double-border / stacked-shadow busyness).
- **Rhythm:** a consistent `mt-4` between stacked zones.

This gives the "lit sections" effect (cf. Stanley's glow-sectioning) with matte tone instead of
glow, and mirrors how a card-based right rail already reads as sections. The human header
(greeting) floats **above** the zones, unzoned. Reference impl: `start-page.tsx` (Numbers ·
Daily ideas · Outliers zones). Any at-a-glance chrome (e.g. the progress rings) belongs anchored
to its content (beside the greeting), not floating as a top-center band.

### Type
- Sans: `--font-inter` — all UI chrome, all weights.
- Serif: `--font-serif` — **voice-moments ONLY** (greeting line, hero). Never body/chrome.
  Currently wired to **Newsreader**. Candidate swap → **Fraunces** (more optical character,
  further from Claude's serif feel). Swapping requires `next/font` wiring in the root layout
  — until then `--font-serif` stays Newsreader. Tracked as a follow-up, not blocking.
- Mono: `--font-mono` — **deliberate** micro-copy, not a bug. Carries surface subtitles and small
  uppercase labels (`/feed`'s subtitle; `/calendar`'s day names, `TAP TO PLACE`, legend, `REEL`).
  It reads as a rendering fault at first glance; it is not. Check `font-mono` in the source before
  "fixing" it.
- Weights: never declare `--font-medium` / `--font-semibold` / `--font-bold` in `@theme`. In
  Tailwind v4 `--font-*` is the font-**family** namespace, so those generate
  `.font-medium { font-family: 500 }` and shadow the built-in weight utilities — silently flattening
  the whole app to 400. The built-in `font-{medium,semibold,bold}` utilities already work. (Fixed
  2026-07-10, `c22cdf82`; this is why `--font-serif` correctly yields Newsreader.)

### Radius scale
`4 / 6 / 8 / 12 / 16 / 20 / 24` px. Cards 12, inputs/buttons 8, header 16, modals 12.

### Layout traps
- **A grid item needs `min-w-0`.** Grid (and flex) items default to `min-width: auto`, so a card
  cannot shrink below its own min-content no matter what `w-full` claims. On a narrow viewport the
  item keeps its intrinsic width and the page grows a horizontal scroll. It also starves any inner
  `truncate` of shrink pressure, so the text never ellipsizes — it just pushes the card wider.
  Every `w-full` grid item is a candidate. (Fixed on `IdeaCard` 2026-07-10, `47d6502a`: 513px card
  in a 358px column, 139px of page scroll.)
  Detect it: at 390px, find elements where `scrollWidth > clientWidth` while `overflow-x` computes
  to `visible` — a box whose content is wider than it is, that cannot scroll. Assert the page's real
  scroll container has `scrollWidth === innerWidth`; `document.documentElement.scrollWidth` lies here,
  because the app scrolls in a `relative h-full overflow-auto` div, not on the document.

## Accent dosage (LOCKED 2026-06-24)
**Monochrome by default. Accent is the rare exception — used REALLY sparingly, if at all.**
The UI is cream-on-charcoal; color is not a styling tool. This is the rule that separates us from
Claude (which floods its terracotta everywhere). Goal posture: a screen with **zero** accent is the
norm, not a failure. Pattern is the quiet end of Linear / Vercel / Whop.

**Default = NO accent.** Every accent use must be *justified* and is opt-in, not a default. If you
can't name the specific high-meaning reason, it gets none. Aim for **at most one** accent element
visible on a screen at a time; often zero.

**The only sanctioned uses (and even these are optional):**
- The single live "presence/liveness" signal (e.g. the audience "personas ready" dot) — one per view
- The lit node in the constellation / SIM mark
- The brand mark / logo itself
- (Active-state ticks, selection, focus → prefer NEUTRAL; do not reach for accent here)

**Accent is NEVER allowed on:**
- Primary buttons / the composer send → `--color-action` (neutral cream)
- Icon buttons, skill pills, chevrons, placeholders, tabs, toggles → cream / muted
- Links, borders, large fills, hover states, charts, badges, progress — all neutral
- Anything "to make it pop" — that instinct is the thing we are removing

**Why this hard line:** at near-zero dosage the *hue* barely registers, so the Claude
resemblance dies on any color — this is why the hue itself (terracotta vs red) is not the
de-Claude lever; the dosage is. `--color-error` stays reserved for genuine destructive/error
states; accent ≠ error, never conflated.

**Emphasis without color:** weight, *italic* (serif voice-moments), size, spacing, and hierarchy —
never paint.

**Identity load-bearing parts** (the brand lives here, since color is essentially absent): the
**constellation / SIM motif**, the **serif voice**, copy, and layout. Invest there — that is where
distinctiveness comes from, not the accent.

## Brand mark & naming (updated 2026-07-07)

**The mark is the Maven gull** — a single bird in flight drawn as one tapered ink-brush
stroke (wings arched up, tips swept out, a soft dip at the body). **Monochrome, no color** —
one closed path filled with `currentColor`, so it inherits the surrounding text color on any
ground (cream on charcoal, charcoal on cream). It replaces the retired **stele "n"** mark.

- **Component:** `src/components/brand/maven-logo.tsx` → `<MavenMark size />` (bare mark,
  sidebar/favicon) and `<MavenLogo />` (mark + **"Maven"** wordmark, Inter, sentence-case).
- **Standalone assets:** `public/brand/maven-mark.svg` (charcoal `#1c1b19`, for light grounds)
  and `public/brand/maven-mark-light.svg` (cream `#ece7de`, for dark grounds).
- **Favicons:** `public/brand/icon.svg` and `public/brand/apple-icon.svg` — the gull in cream on a
  charcoal `#262624` tile (self-contained so it reads on any browser chrome). Wired through
  `metadata.icons` in `src/app/layout.tsx` (not file-based) so the flag can switch them.
- **New look** (`NEXT_PUBLIC_NEW_LOOK`): `public/brand/next-icon.svg` / `next-apple-icon.svg` (the
  coral mark on an ink `#191918` tile), `public/brand/maven-mark-next.svg` (bare coral mark, tight
  box), and `src/components/brand/next-og-card.tsx` for both opengraph images. Each carries a copy
  of `MARK_PATH_NEXT`; `brand-assets.test.ts` fails if they drift from the component.
- **Path (locked):** `M34 66 Q50 30 84 24 Q106 20 120 48 Q134 20 156 24 Q190 30 206 66 Q192 38
  158 34 Q138 32 120 58 Q102 32 82 34 Q48 38 34 66 Z` on `viewBox="0 0 240 96"`.

**Naming boundary (house of brands):** **Maven** is the creator app (the product name users
see — chrome, marketing, SEO/OG titles, the wordmark). **Numen Machines** is the company (it
signs the footer `© … Numen Machines` and stays). The engine/model is **Anima**. So a
Numen→Maven rename is *not* a blind find-replace: product strings → Maven; the company name,
the internal `NumenTier` billing type, engine/system-prompt internals (e.g. the "Numen
co-pilot" voice), and the `numen.*` localStorage keys deliberately stay Numen.

## Hard rules (the guard test enforces these)
`src/components/reading/__tests__/reskin-matte.test.ts` asserts NO coral-glow / NO glass in
reading components — keep it green. Generally:
1. No `#fff` text → use `--cream-primary`.
2. No `#FF7F50` / `#07080a` / `#18191a` (dead Raycast literals).
3. No glass gradients, no glow halo (`0 0 Npx`), no inset white-shine, no coral. Matte **dark** drop-shadows via the depth scale (`--shadow-rest`/`lift`/`press`/`float`, always with a vertical offset) ARE allowed — that is the Hybrid elevation lever.
4. Consume tokens, never hardcode hex. (Known offenders to migrate: `saved-item-card.tsx:234,252`, `error.tsx`, `opengraph-image.tsx`.)

## Accessibility preferences (2026-08-21)
`globals.css` handles two OS preferences centrally — never re-implement per component:
- `prefers-contrast: more` — hairlines 6%→16% (border tokens AND the literal
  `border-white/[0.06]` family), hover borders 10%→24%, `--color-foreground-muted` steps up
  to `--color-cream-secondary`. Resting values are unchanged; the guard's colour rows still
  describe the default state.
- `prefers-reduced-transparency: reduce` — kills every `backdrop-filter` (incl. inline-styled
  ones, via `!important`). Frosted fills all ship ≥0.75 alpha so surfaces stay legible.

Motion: the signed-in interaction contract is a pending proposal in `docs/MOTION-CONTRACT.md`;
the marketing scroll-reveal layer is `docs/motion-guidelines.md`.

## Component map (target UI surfaces)
| Surface | Location |
|---|---|
| Ambient audience / AudienceLens | `src/components/audience-lens/` (`AudienceLens.tsx`, `audience-presence.tsx`, `PopulationSwarm.tsx`) |
| Audience creation flow | `src/components/audience/` (`audience-form`, `calibration-flow`, `persona-edit-form`); routes `src/app/(app)/audience/*` |
| Library page | route `src/app/(app)/library/page.tsx`; cards `src/components/saved/` |
| Skills UI / thread cards | `src/components/thread/` (`message-blocks.tsx` dispatcher + `*-card-block.tsx`); reading `src/components/reading/` |
| Composer | `src/components/app/home/composer.tsx` + `composer-controls.tsx` |

## Follow-up (stale-doc cleanup — not blocking)
`CLAUDE.md` branding line + "Raycast Design Language Rules" section are wrong and should be
replaced with a pointer here. `BRAND-BIBLE.md` + `docs/tokens.md` etc. should be regenerated
from `globals.css` or deleted. Tracked, not yet done.

## Next look (behind `NEXT_PUBLIC_NEW_LOOK`)

Owner ruling 2026-11-18: this look replaces the flat-warm charcoal system above. Dark is the
default (owner ruling 2026-12-05; light was the default until then): the server renders
`data-theme="dark"` and the head script repaints light only when Light, or Match system on a light
system, is stored (`src/lib/theme/theme.ts`, `DEFAULT_THEME`). The landing at `/` is dark only
(owner 2026-12-05): page `#111111`, bands `#0a0a0a`, the app windows it shows at `#191919` (its own
the app's desktop ground), so they stand a step above the
page with no glow (`landing.module.css` `.root`). Until
cut-over both exist. With the flag on, the root layout renders
`<html data-look="next" data-theme="light|dark">` and the scoped blocks in `globals.css`
(`:root[data-look="next"]` and `…[data-theme="dark"]`) re-value the semantic tokens. Spec:
`docs/superpowers/specs/2026-11-18-foundation-look-and-shell-design.md`.

Guards: `design-token-drift.test.ts` (every row below, both themes) and
`next-look-contrast.test.ts` (contrast computed from the CSS, cycles, completeness).
Scripts: `scripts/next-look-probe.cjs` records the flag-off app (tokens, `<html>` attributes,
landmarks, chrome screenshots) and `scripts/next-look-compare.cjs` compares two recordings.

### Next look: colour

| Token | Role | Light | Dark |
|---|---|---|---|
| `--color-background` | ground (dark: desktop; the phone's is `#151515`) | `#f9f9f7` | `#191919` |
| `--color-sidebar` | the desktop sidebar's panel, edged by a hairline, and the phone's menu (dark phone: `#111111`) | `#f2f1ee` | `#212121` |
| `--color-surface` | card | `#ffffff` | `#1f1f1f` |
| `--color-float` | floating layer: message field, popover and menu, dialog, sheet, toast (it wears the float shadow) | `#ffffff` | `#303030` |
| `--color-surface-elevated` | raised control on a card, tooltip | `#f0efec` | `#303030` |
| `--color-surface-sunken` | tint fill: secondary button, chip, search field | `rgba(25, 25, 24, 0.05)` | `rgba(255, 255, 255, 0.06)` |
| `--color-border` | hairline: card and control edge, divider, sidebar edge | `rgba(25, 25, 24, 0.1)` | `rgba(255, 255, 255, 0.1)` |
| `--color-border-hover` | hairline, hovered or focused | `rgba(25, 25, 24, 0.18)` | `rgba(255, 255, 255, 0.18)` |
| `--color-foreground` | text, icons | `#191918` | `#efefef` |
| `--color-foreground-secondary` | secondary text | `rgba(25, 25, 24, 0.64)` | `rgba(255, 255, 255, 0.57)` |
| `--color-foreground-muted` | placeholder, unit, disabled | `rgba(25, 25, 24, 0.48)` | `rgba(255, 255, 255, 0.4)` |
| `--color-action` | primary button | `#191918` | `#efefef` |
| `--color-action-foreground` | text on the primary button | `#ffffff` | `#191919` |
| `--color-hover` | overlay tint on hover | `rgba(25, 25, 24, 0.045)` | `rgba(255, 255, 255, 0.075)` |
| `--color-active` | overlay tint, pressed or selected | `rgba(25, 25, 24, 0.075)` | `rgba(255, 255, 255, 0.15)` |
| `--color-track` | empty part of a gauge or progress line | `rgba(18, 18, 17, 0.07)` | `rgba(255, 255, 255, 0.09)` |
| `--color-gauge-track` | empty part of a thread gauge, the pack's progress line and the mini curve | `rgba(18, 18, 17, 0.12)` | `rgba(255, 255, 255, 0.17)` |
| `--color-above` | 6+ above usual, graphic and text | `#17783b` | `#62d892` |
| `--color-above-soft` | its pill background | `#e3f3e8` | `rgba(98, 216, 146, 0.14)` |
| `--color-below` | 6+ below usual, graphic | `#ec4a35` | `#ff5f4c` |
| `--color-below-text` | 6+ below usual, text | `#c5371f` | `#ff8778` |
| `--color-below-soft` | its pill background | `#fde9e4` | `rgba(255, 98, 80, 0.16)` |
| `--color-glass` | floating chrome fill | `rgba(255, 255, 255, 0.78)` | `rgba(48, 48, 48, 0.8)` |
| `--color-glass-field` | the phone's message field (the Claude app's #303030 over the page, the page showing through) | `rgba(255, 255, 255, 0.78)` | `rgba(55, 55, 55, 0.8)` |
| `--color-scrim` | behind a sheet | `rgba(0, 0, 0, 0.42)` | `rgba(0, 0, 0, 0.6)` |

`--color-accent` stays `#FF6363` and is the brand mark only. `--color-success` aliases
`--color-above`; `--color-error` aliases `--color-below-text`.

Dark is claude.ai's palette (measured from its `--cds-*` sheet, 2026-12-04): neutral greys with no
warm cast, white text at .93 / .57 / .40, hover and selected at white 7.5% / 15%. Two fills carry
depth: a card (`bg-surface`, `#1f1f1f`) sits one faint step above the ground
and is flat, edged by the 10% hairline (claude.ai's card line is 12%, measured 2026-12-05), and a
floating layer (`bg-float`) sits clearly lighter and is the only thing that casts a shadow, as
Claude's message field and menus do. The sidebar's edge is the same hairline in both themes, and
the message field's controls are ghosts in both. In light both fills are white. Anything
that wears `--shadow-float` takes `bg-float`; a part inside it painted "the panel's colour" (a
segment's lit option, a cut-out ring) takes it too.

The dark ground and the sidebar follow the platform (owner 2026-12-10: the phone is the Claude iOS app,
the desktop the Claude desktop app, each on every screen). Desktop, measured on Claude desktop: the page
`#191919`, the sidebar lighter than the page (`#232323` measured, `#212121` here so grey text on a lit row
keeps 4.5:1). Phone, measured on the iOS app: the page
`#151515`, the menu `#111111`, darker than the page (an `@media` rule after the dark block).

Rules: one meaning per colour (green and coral only say "against your usual"; ink is action).
`--color-foreground-muted` never carries information on its own. `--color-below` is for arcs,
dots and curves; text uses `--color-below-text`. Buttons are ink (light) or white (dark), never
coral.

### Next look: elevation

| Token | Use | Light | Dark |
|---|---|---|---|
| `--shadow-rest` | card | `0 0 0 1px var(--color-border)` | `0 0 0 1px var(--color-border)` |
| `--shadow-lift` | card hovered (desktop) | `0 0 0 1px var(--color-border-hover)` | `0 0 0 1px var(--color-border-hover)` |
| `--shadow-press` | pressed | `0 0 0 1px var(--color-border)` | `0 0 0 1px var(--color-border)` |
| `--shadow-control` | control resting on the ground: icon button, chip, New chat | `0 0 0 1px var(--color-border)` | `0 0 0 1px var(--color-border)` |
| `--shadow-glass` | glass chrome on the phone: the header's buttons and title pill (the Claude app's rim) | `0 0 0 1px var(--color-border)` | `inset 0 0 0 0.5px rgba(255, 255, 255, 0.2), inset 0 1px 1px rgba(255, 255, 255, 0.06)` |
| `--shadow-float` | popover and menu, desktop dialog, toast (on `bg-float`) | `0 0 0 1px var(--color-border), 0 2px 4px rgba(0, 0, 0, 0.06), 0 10px 28px -6px rgba(0, 0, 0, 0.16)` | `0 0 0 1px var(--color-border), 0 4px 8px rgba(0, 0, 0, 0.08), 0 12px 28px -2px rgba(0, 0, 0, 0.24)` |
| `--shadow-field` | the message field (on `bg-float`) | `0 0 0 1px rgba(25, 25, 24, 0.12), 0 4px 20px rgba(0, 0, 0, 0.035)` | `inset 0 0 0 1px rgba(255, 255, 255, 0.08), 0 4px 20px rgba(0, 0, 0, 0.035)` |
| `--shadow-field-focus` | the message field while focused | `0 0 0 1px rgba(25, 25, 24, 0.12), 0 4px 20px rgba(0, 0, 0, 0.075)` | `inset 0 0 0 1px rgba(255, 255, 255, 0.08), 0 4px 20px rgba(0, 0, 0, 0.075)` |
| `--shadow-button` | primary button | `inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 10px 20px -10px rgba(0, 0, 0, 0.45)` | `0 0 0 0 transparent` |
| `--shadow-sheet` | sheet | `0 -20px 50px rgba(0, 0, 0, 0.3)` | `0 -20px 50px rgba(0, 0, 0, 0.6)` |

Flat by design (owner 2026-12-05, measured against claude.ai): a card or a control on the ground is its
hairline and nothing else, in both themes; only the message field and floating layers cast a shadow.
Consume these as `shadow-[var(--shadow-float)]`. The utilities `shadow-float`, `shadow-button`
and `shadow-rest` carry the legacy value: Tailwind copies a shadow token into its utility at
build time. Glass = `bg-glass` plus `backdrop-filter: blur(24px) saturate(1.6)` as an inline
style, only where chrome floats over content (controls on a video, the phone's pushed header). The
phone's message field is lighter glass, as the Claude app's (owner 2026-12-10, calibrated in iOS
Safari against its screenshots): `bg-glass-field` and `blur(5px)`, the words under it still seen as
shapes, a 0.5px rim at white 20% and no fall. Closed (empty, nothing focused or picked) it is the app's single row, a full pill 16 from the sides: + · the text · send; it opens to two rows on focus. The page goes soft under the phone's header and in the
gap under the field (`ScrollEdge`, `src/components/shell/glass.tsx`); above the field it stays sharp. The phone has no bottom tab bar: the left drawer, an opaque panel, is its one way
around.

The phone's chrome is the Claude iOS app's (owner 2026-12-09). The pushed header has no band behind
it: a 44 round glass button at the left (Back, or the menu's lines in a chat not opened from Library),
the title (and the subtitle under it) in a glass pill that hugs it in the middle, a 44 round glass New
chat at the right; the screen scrolls under them and starts below them at rest. Its glass lays the
sunken tint over `bg-glass` (`#373737` on the dark ground; the app's pills measure `#353535` to
`#383838`); its one blur object is `GLASS` in `src/components/shell/glass.tsx` (`shell-guard.test.ts`).
The drawer (`min(77vw, 320px)`) slides in from the left and pushes the page aside: the page stays in
view at the right as a card (radius 40, the hover hairline, its content faded to 40% under the ground
at 60%, the menu's colour round its corners), and a tap on it closes the menu. In the menu: Attila and
a round search (the palette) at the top, the places as 50-tall rows at 17 with no fill, Recent (a
speech-bubble glyph per chat, the open one lit by `bg-active`, a small spinner for a chat whose run
goes on in the background) and "View all" to Library, and at the foot the account's picture (Profile,
Earn, Settings and Log out behind it, in a menu) and New chat, a white pill.

### Next look: type, radius, parts

Inter only. Four weights: `font-[430]` text, `font-[560]` label, `font-[640]` title, `font-bold`
numbers and screen titles. A number that counts or updates is tabular (`tabular-nums` on its element).
Running text keeps proportional figures: in Inter tabular figures also make the hyphen a digit wide
(owner 2026-12-04).
In dark every weight drops a step: light on dark reads heavier, and claude.ai's dark UI runs text
400, controls 435, labels 520. Running text inherits 400; `font-medium` / `semibold` / `bold` /
`extrabold` are 460 / 540 / 620 / 700 (re-valued `--font-weight-*`); the arbitrary weights are
remapped by class in `globals.css` ("Dark weights": label 560 → 500, title 640 → 560, 480 → 435,
and so on), guarded by `next-look-dark-weights.test.ts`. A new arbitrary weight needs its row.

Sidebar (desktop, redesign 2026-11-26, measured against claude.ai): a panel in `--color-sidebar`
with a `border-border` hairline on its right edge; rows 34 tall, 14px (`text-reading`) at 480, text
at full strength whether current or not, the current row lit by `bg-active`; the section label is
the only quiet text (`text-label`, secondary); the account sits under a divider. New chat is the
first row, marked by an ink dot (`bg-action`), never coral. The brand is `MavenLogo` (the new-look
lockup: the heavier mark set against its ink, then "Maven" at 680, -0.04em).

| Role | Utility | Size / line |
|---|---|---|
| Screen title | `text-3xl font-bold leading-[35px] tracking-[-0.035em]` | 30 / 35 |
| Verdict line | `text-heading font-[640]` | 22 / 26 |
| Title | `text-title font-[640]` | 16 / 22 |
| Text | `text-ui` | 15 / 21 |
| Meta | `text-meta` | 13 / 18 |
| Small label | `text-label font-[560]` | 12 / 18 |
| Micro label (no user at present) | `text-micro font-[560]` | 10 / 14 |
| Figure | `text-figure font-bold` | 62 / 58 |
| Large figure | `text-figure-lg font-bold` | 76 / 72 |

Radius (tightened 2026-11-26 toward the Claude app; re-valued in `:root[data-look="next"]`, the
`@theme` scale is untouched): thumbnail, chip, icon button `rounded-lg` 8 · button, page search field `rounded-xl` 10 ·
tile `rounded-2xl` 12 · card, bubble, toast, message field `rounded-3xl` 16 (claude.ai's composer is 14) · sheet top `rounded-4xl` 20.
On a phone a card on a page is 24 (`max-md:rounded-[var(--radius-phone-card)]`, owner 2026-12-11, toward the Claude
app's page cards): `Card` carries it; a page card that spells `rounded-3xl` itself adds it. Sheet groups, bubbles,
toasts, dialogs and the message field keep `rounded-3xl`.
`rounded-full` is for avatars, dots, the sheet handle and a few round controls (the jump button, a
thumbnail's remove cross), not for chips, icon buttons or buttons: a button keeps the Button's own radius
(owner 2026-12-04, after 21 pill overrides had crept back; guard `src/components/ui/__tests__/no-pill-buttons.test.ts`).

Parts (`src/components/ui`): `Card` and `Tile`, `Button` (`primary`, `secondary`, `quiet`; `lg`
is 50 tall, `xl` is 56), `IconButton`, `Chip`, `Badge` (the tag), `Sheet`. Shell
(`src/components/shell`): `SideNav` (desktop), `Drawer` with its `MenuButton` (phone; no tab
bar), `PlaceHeader`, `PushedHeader`, `NextShell`.

Result page (`src/components/result`, logic in `src/lib/result`; specs
`docs/superpowers/specs/2026-11-19-result-page-design.md` and
`docs/superpowers/specs/2026-11-25-result-video-focus-design.md`): `ResultPage` (loading, running,
stalled, not found, no audience, result), `VideoResult` (phone column / desktop grid) drawn through
the first block's layout parts (`FirstCard`, `WideFrame`, `LineFrame` in `first-block.tsx`), `Hero`,
`Player`, `ViewerCount`, `Curve` with `SceneStrip`, `Moment`, `ScoreCard`, `CompactPlayer`, `PanelSwitch`
(Audience · Engagement, Audience first: owner 2026-12-07), `AudiencePanel` with `AudienceRing`,
`EngagementPanel` (the Brain page folded in). One playhead for all of them:
`PlayheadProvider` / `usePlayhead()`. Rules of that page:

- Coral (`--color-below`, text `--color-below-text`, band `--color-below-soft`) marks the scene the
  sentence names (its part of the line, its tile in the strip, Engagement's break tag when the break
  is that scene) and, on the Audience panel, who left (owner 2026-12-07: the app's one accent, not a
  new orange): the ring's gone dots, the legend's "left", the rows' dots, meters and words; strongest
  for the groups that left in the named scene.
- Tokens only; `result-guard.test.ts` enforces it. Glass exists in one place, the play mark on
  the video (`PlayMark` in `player.tsx`, blur as an inline style).
- The video is in focus: on a phone the first card holds the video, the count under it, then the
  line with the strip; on a wide window the video stands large at the left with the count under it, and stays in view while
  the panels scroll (sticky, from a 740-tall window, where it fits; owner 2026-12-04),
  and the sentence has the right column's first card to itself. The gauge is not on this page.
- The numbers are counts of 1,000 viewers (`count.ts`: a stored share times ten, rounded): under
  the video, in the pinned player and on Engagement. A count is never read off the headline's
  rounded percent; the craft grader's score is never shown.
- While the playhead moves, the line's readout shows a stored value (the end of the scene under
  it), and its dot sits at that point; the count under the video shows the line's value at the
  moment.
- Engagement's four bars are drawn on tracks of one length (the row with the highest value carries
  "Most likely", the other rows keep its room), so the bars compare.
- The score card (`score-card.tsx`): the score over 100, the sentence, then six numbers as tiles
  (Watching: Hook, Watch time, Finish; Actions: Shares, Saves, Comments), each with a thin meter that
  grows in when the result lands from its run. Ink only.
- Engagement: "What viewers are likely to do", then "Attention, scene by scene": the brain in porcelain
  (`look="porcelain-light" | "porcelain-dark"` on `CortexCanvas`, `cortex-porcelain.ts`; the default
  `"scan"` is the legacy look) as a band across the card's top, following the playhead, and one row per
  scene (`scene-attention.ts`): its frame, a word (Locked in, Holding, Breaks, Drifting, Lost them), its
  times, its words, the model's attention as a bar; the scene that loses the most is "Breaks" with the
  share it loses. A row plays from its scene. The four curves it replaced rose the same way on every clip.
- To look at it: `/dev/result?fixture=<name>` and `node scripts/result-shots.cjs --out <dir>`.
- Each panel lays itself out for the width it gets, not the window's (container queries and
  `audienceLayoutFor`), so a tablet or a narrow window never cuts a part off. The line under the
  video does the same (`UNDER_LINE`): in a box under 290 its second part stands under the first in
  every state.
- The running screen (`Running`; what the run's stream has said so far is `useRunStream` over
  `run-progress.ts`) is the result's first block building itself, drawn by the same layout parts:
  the tile (the creator's own clip when this tab started the run from a file, else the post's
  cover, else the first scene frame that arrived, else an empty tile), "Building your 1,000
  viewers" with the time since the start, a dotted base where the line will be with a band of light
  travelling along its dots, and the strip's tiles filling as the frames arrive; beside it (under it on
  a phone) who is watching, each group's dot breathing in turn, and the score card's shape with
  nothing in it. No count, no line, no percent, nothing coral. A result that
  arrives while it is open lands (`landing.tsx`): the tile keeps the picture the running screen
  showed until the player's own is there (`run-video.ts`), the count rolls from 1,000, the line
  draws itself, the rest comes in; opacity and the line's stroke only, `motion-safe:` only
  (keyframes `result-*` in `globals.css`). Its moments on the dev page:
  `/dev/result?fixture=early&processing=1&elapsed=<s>[&runframes=<n>][&own=1][&cover=<url>][&land=<s>]`.

The message field and the thread frame (`src/components/thread-next`; spec
`docs/superpowers/specs/2026-11-20-thread-field-design.md`; rebuilt 2026-11-26 on the Claude app's
composer): `ThreadField` (a solid card, radius 20, padding 12; row 1 the text at full width, row 2 one
toolbar, the same on Home and in a thread: `+` outlined · Skills (once a skill is picked, a soft tag
"Hooks · 1" with a cross) · the audience ("Audience: @handle", opens the audience sheet) · send, a 32
ink square, faded while off; no skill pills since 2026-11-26), `MoreSheet` (titled "Skills": every
skill with its line and price, the picked one marked, then the profile read; the audience and the
platform lens are in the audience sheet), `NextUserTurn` (the bubble, with a video tile), the "Maven" label
and `FollowupChips`. Rules of these parts:

- The field is solid, not glass (since 2026-11-26): the thread passes behind it and is hidden. The
  folder's guard (`thread-next-guard.test.ts`) refuses colour literals, palette names and backdrop
  utilities.
- The picked skill's tag is named for the skill and never changes; its price is drawn short ("· 1")
  and read as a description ("1 credit"), also on send. Its label reopens the menu; its cross (or
  Backspace in an empty text) puts back chat.
- The field holds one attachment at a time and always says what the send does: a video selects
  Simulate, a file for a profile read returns the field to chat, picking a skill clears a staged file.
- Next-step chips sit under the last answer only.
- To look at it: `/dev/field?state=rest|hooks|typed|video|simulate|more|streaming`. To send from it in
  a browser on the dev server, open `localhost`, not `127.0.0.1` (the cross-site check refuses POSTs
  from a different host name).

The thread between a send and its answer (spec
`docs/superpowers/specs/2026-11-25-thread-feel-design.md`; parts in `src/components/thread-next` and
`src/lib/thread-next`):

- **Where a new turn sits.** A turn sent in this visit goes to the top of the thread's window and the
  answer grows under it; the view does not follow the growing end. Each turn is one element
  (`data-turn`, `PersistedThreadStream`); the sent one takes the window's height as its least height
  (`data-room`), so it can reach the top. A chat that was only opened ends at its end, with no room.
  The scroll's rules live in `useThreadAutoscroll` (`anchorNextTurn`, `settle`, `scrollToLatest`); a
  send is armed where its run really starts, and each send has a number (`data-send`) so the right
  turn is found. "Go to the latest" (`JumpButton`) shows when more than 150 px of the answer is under
  the field.
- **The chat's mark** (owner 2026-12-04, spec `2026-12-04-home-newchat-chat-mark-design.md` §5): no
  name and no brand mark above an answer (the turn's `<h2>` "Attila" is `sr-only`). `AudienceMark`,
  seven dots in ink (never coral), is the chat's presence: working (dots lighting in turn) at the head
  of the wait's line and under an answer still being written; resting under the latest answer only.
- **The wait.** One status line (`RunStatus`): the working mark, then "Thinking" until the run is named, then the run's own
  words from the stage it reports (`statusWords`; the table is in the spec, section 4.2) and, at the
  right, how long such a run takes ("about 20 s", then "taking longer"). No dots, no counting clock,
  never "Simulating your audience". Hooks, ideas, a script and a remix draw their card at once as an
  outline (`AnswerOutline`) with the line in its header. What a run reads is one row
  (`EvidenceRow`): up to five covers and the run's headline word for word.
- **The landing.** When the cards arrive, their rows come in one after another (`land` inside a
  `LandingGroup`, 420 ms each, 70 ms apart). It is drawn once per answer (`src/lib/thread-next/landing.ts`):
  a turn that waited in this visit, or the copy mounted in its place within 1,600 ms. A chat opened
  later is at rest.
- **A score** that lands on a gauge in view draws its arc and counts up in 700 ms; a stored score is
  at rest. **A plain answer** fades its new words in as they stream, and has Copy under its last text
  part once it has ended.
- **Motion classes** (`globals.css`, used only here): `land`, `audience-mark` (working), `ghost-bar`,
  `gauge-draw`, `word-in`. The working mark and `ghost-bar` loop only while a run is live; the words of
  the wait no longer shimmer (`run-words` is retired, owner 2026-12-04). Nothing animates height, width,
  top or left: a card takes its size at once and its parts fade in. Each class has its rest state under
  reduced motion.
- **The field** shows Stop until the answer is in. A run the chat dispatched keeps its stream open after
  the cards: the field then shows its send arrow, off until the stream closes, and Stop again if that
  takes more than 8 s. After a skill's own run the field is at rest from the moment the run reports done.
- To look at it: `/dev/answers?state=w1|w2|w3|w4|w5|w6|wl` (`wl` plays a landing).
- **A script's beat** carries its name above its words (spec `2026-11-25-thread-depth-design.md` §3.1,
  `beatName`: the label as sent, "CTA" written "Call to action"): 12 / 16 at 640 in the secondary ink,
  1 under, so a named beat is 17 taller; its outline draws a 9 bar there. Copy takes the words only.
- **"How to film it"** (§3.2), under "Add your take" only when a beat has a filming cue or the script a
  shoot plan: a quiet button, 40 tall, 14 / 570 in the secondary ink, the sunken fill and the ink on hover
  and press; on a phone full width, 6 under the primary; from 768 on the primary's row, 8 to its right, 14
  each side of its words. It opens the look's sheet (`FilmSheet`): a row per beat with a cue
  (the name 13 / 18 at 640, its span "0 to 3 s" in the muted ink, the cue 14 / 20), then "Shots", "Text
  on screen", "Setup", "Edit"; no button in it. `/dev/answers?state=p10c|p10p`.
- **A hook's row** (§3.3) shows the video it is built on, 6 under its line: the cover 16 by 22 at radius
  4 and "@handle · 854K views" (13 / 18, secondary, one line); it describes the row's button and is no
  link of its own. Ideas show none. `/dev/answers?state=p3v`.
- **A follow-up from inside the thread** (a card's or a sheet's "Script this one", a chip) tapped while a
  run that has its answer in has not yet folded into the thread is held, not sent: the field shows Stop,
  and it goes once that run has folded (at the latest after 8 s, never under an open sheet). Sent at the
  tap it would cancel the open stream and the first answer would be stored after the new question.
- **A fold waits for an open sheet.** A run is not folded into the thread while a sheet of the look
  (`AnswerSheet`, counted in `src/lib/thread-next/open-sheets.ts`) is open: the fold replaces the live
  turn, and the sheet with it. It runs when the sheet has closed.
- **The account read's card** (spec `2026-11-25-thread-depth-2-design.md` §3; `AccountAnswer`, its words
  from `src/lib/thread-next/account-card.ts`): who was read (the avatar 40, initials when there is no
  picture; "@handle" 15 / 21 at 640; "12.4K followers · 86 videos" 13 / 18 secondary), then groups under
  a hairline: "What works" (the two most viewed videos: the cover 30 by 40 at radius 6, the caption on
  one line 15 / 21 at 520, its views 13 / 18; a cover that is missing or fails leaves the tile with the video mark in it), "To fix" (one plain
  sentence pair for each of the runner's lines), one line of habits (13 / 19 secondary), and the primary
  "Ideas from what works" with its price. A part with nothing to show is left out. No chip that starts
  an Ideas run sits under it. `/dev/answers?state=p14|p15`.
- **A remix's "How to film it"** (§4): the script card's quiet button under "Script it", there when the
  page has a decode or a shoot plan. Its sheet: "Why the original worked" (each text folded to its lead,
  one "More" for both), then your version beat by beat (read from the blueprint route when the sheet
  first opens, two ghost rows meanwhile: the role's name, its span, the words in quotes, then the shot,
  "On screen: …" and what to do differently in the secondary ink), then the plan's rows. A read that
  failed is tried again at the next open. `/dev/answers?state=p11c|p11d`.
- **Maven's pick** (spec `2026-11-25-maven-pick-design.md`; `PackSentence`, its words from
  `src/lib/thread-next/pick-line.ts`): under a pack of two or more hooks, in the measured line's place
  and type (15 / 22 in the ink), "Maven would post hook 1." and the writer's plain reason (`why`) for
  its first-ranked hook, until every row is simulated; then the measured line, also when it names
  another hook. A reason is used when it is one line of at most 140 characters with three words or
  more, no web address and not the hook's own words; it is shown as a sentence, a dash as a comma.
  In a landing it comes in after the button. No reason, an older pack, or ideas: no line. The hook's
  sheet shows the same reason whole under "Why it works", else its folded note as before.
  `/dev/answers?state=p3|p5|p3n`.

Rules that are not in the spec:

- Navigation glyphs come from `src/components/shell/icons.tsx` (the reference's own drawings),
  not from Phosphor.
- The keyboard ring sits 2px outside a control by default. Inside scroll or overflow containers
  use `SHELL_FOCUS` (`nav-config.ts`), which draws the same ring inside.
- Under the flag a caller's plain class loses to a primitive's `next:` default: override with a
  `next:`-prefixed class.
- Write `next:` first in a class (`next:hover:…`): the parity test strips classes by that prefix.
- A press is `motion-safe:active:scale-[0.98]`, and its transition must cover `scale`.
