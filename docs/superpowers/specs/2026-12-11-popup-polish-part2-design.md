# Popup polish, part 2: one desktop dialog family and one menu look

Owner 2026-12-11: approved ("continue with your recommendation") after the part 2 proposal. Part 1 (#749, #750) shipped
the $1 wall on `shell/desktop-dialog.tsx`. Measured references: project memory `claude-desktop-dialogs-measured-2026-12-11`
(his 15 Claude desktop screenshots, `~/Downloads/Sources/Claude Desktop Screenshots/`). Desktop only: every change is in a
desktop branch or behind `md:`; the phone (< 768) stays pixel-identical, proven at 393.

## 1. Three desktop layers, three shared parts (`src/components/shell/`)

| Part | Claude's | Ours |
|---|---|---|
| `DesktopDialog` (live) | "Delete session?": 400, #303030, r16, no ✕, 28 buttons | yes/no dialogs: session expired, confirms |
| `DesktopPanel` (2b) | Settings / Upgrade: #1f1f1f, r16, 1px line, header (title 15 semibold left, ✕ right, 16 from the edge), a line under it, the body scrolls | the desktop dialogs of `answer-sheet` (its `if (wide)` branch only; skill-cards session agreed, tell it before pushing), `sheet-shell`, `posted-sheet` |
| desktop menu classes (2a, `desktop-menu.ts`) | the chat "…" menus, the composer "+", the model picker | every desktop menu and popover |

**Menu, measured:** #303030 (`bg-float`), a 1px line at white 4% (dark), radius 12 (`rounded-2xl` in the new look),
6 at the sides and 4 at the top and bottom; rows 28 tall, 8 in, radius 8, text 14 regular (`text-sm`), icons 16 in the
light grey 8 before the word, hover and keyboard highlight white 7.5% (`bg-hover`); a shortcut or value at the right
in 13 grey (`text-meta`); separators 1px white 10%, 4 above and below, inset to the rows' text; a destructive item in
the app's red (`text-error`, as the delete confirm already is); a two-line row (a name over a grey line, the model
picker's) about 46 tall, 14 over 13. Width hugs the content (Claude's "…" menus ~150 to 165, its "+" and model menus
~300); a menu keeps a width where its content needs one.

## 2. 2a, menus

Onto the menu classes, desktop only: the account menu (`shell/side-nav.tsx`), the row "⋯" menus
(`library-next/row-menu-layer.tsx` + its steps in `row-menu.tsx` where they draw on desktop), the composer's More
(`thread-next/more-sheet.tsx`), the slash menu (`thread-next/slash-menu.tsx`), the audience picker
(`thread-next/audience-sheet.tsx`), Discover's order menu and filter panel (`discover-next/order-menu.tsx`,
`filter-panel.tsx`), the audience switcher (`audience-next/audience-switcher.tsx`). A filter panel or a step with a
field keeps its controls; only its surface, rows and type follow the menu. Today: rows 44 to 56 tall, 15 semibold,
radius up to 20.

Behaviour unchanged: what each item does, keyboard navigation, focus return, the phone sheets.

## 3. 2b, panels and dialogs

`DesktopPanel` built and the three hand-rolled desktop dialogs moved onto it; the session-expired dialog onto
`DesktopDialog`. Spec'd in detail when 2a has landed.

## 4. Not here

⌘K search, toasts, tooltips, Explore's `UpwardPopover`: part 3, needs his ⌘K, toast and tooltip shots.

## 5. Proof

Each touched suite alone; tsc; next build; guards (type-scale no new failure, dark weights, radius scale). Captures,
dark, before (production) and after: each menu at 1440 from its /dev fixture, and the same fixtures at 393 unchanged.
