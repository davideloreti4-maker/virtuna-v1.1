# Claude-style edges: tokens + message field (new look, both themes)

Owner ask 2026-12-05: "improve the colour and design language, e.g. the composer and all the
borders, light and dark", with a screenshot of the Claude desktop app. Owner picks: tokens +
composer (not a screen-by-screen audit); the light ground stays warm.

## Measured (built-in pane, 2026-12-05)

| | claude.ai | Ours before |
|---|---|---|
| Message field, dark | `#303030`, inset ring white 8%, `0 4px 20px` black 3.5% (7.5% focused), radius 14 | `#303030`, ring white 4%, no shadow, radius 20 |
| Message field, light | `#fff`, ring black 12%, same soft shadow | `#fff`, ring 8% + three-layer card shadow |
| Field toolbar | `+` is a ghost in both themes | `+` and Skills outlined (12%) in light |
| Card edge | inset line 12% (`--cds-border-line`), flat | dark 4%; light 8% + two drop shadows |
| Sidebar edge, dark | `border-right` white 10% (`--cds-border-line-muted`) | none (`dark:border-transparent`) |
| Dark base greys, text, hover | `#191919` / `#1f1f1f` / `#303030`, .93 / .57 / .40, 7.5% / 15% | same |

Dark colours already match. The gap is edges: ours run at about half Claude's strength, and
light cards used drop shadows where Claude draws one crisp line.

## Changes (only in `:root[data-look="next"]` blocks and new-look parts; flag-off untouched)

1. `--color-border` 8% → 10%, both themes (Claude's line-muted: dividers, sidebar edge,
   control rings). `--color-border-hover` 14% → 18%, so the hover/focus step survives.
2. Flat cards and controls: `--shadow-rest`, `--shadow-press` and `--shadow-control` become the
   hairline alone, `--shadow-lift` the hovered hairline alone, in both themes. Only floating
   layers (`--shadow-float`, the sheet) and the message field cast a shadow.
3. New `--shadow-field` / `--shadow-field-focus` for the message field, Claude's values: light
   an outer ring at black 12%, dark an inset ring at white 8%; both with `0 4px 20px` black
   3.5% at rest and 7.5% focused.
4. Message field: radius 16 (`rounded-3xl`, the nearest step on our scale to Claude's 14),
   `bg-float`, `shadow-[var(--shadow-field)]`, focused `--shadow-field-focus`. Toolbar
   controls are ghosts in both themes (the light-only outline goes); a picked skill and a pressed
   video choice keep their `bg-active` tint.
5. Sidebar: the hairline edge shows in dark too.

Not in scope: light ground tone (stays warm), screen-by-screen component borders, legacy look.

## Verification

Guards: `design-token-drift`, `next-look-contrast`, the field's tests. Browser: Home and a
thread in both themes, compared against claude.ai at the same window size.
