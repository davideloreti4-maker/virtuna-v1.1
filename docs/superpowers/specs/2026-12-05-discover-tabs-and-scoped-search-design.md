# Discover: tabs, a scoped search, and a line that says what each place is

Date: 2026-12-05 · Status: approved by the owner 2026-12-05 ("Yes, build it") · Behind `NEXT_PUBLIC_NEW_LOOK` ·
Amends `2026-11-25-discover-design.md` §3.1, §3.2, §3.5 and §6; where they differ, this wins.

## 1. Why

Owner, 2026-12-05: the search bar and the chips under it are unclear to a new user. Nothing on screen
says that Videos are outliers, that Collections group them, that the Watchlist is the creators you keep
an eye on, or that the search can fetch videos live. The three chips also read as filters of one list
(that is how Library uses chips) when they are three different places.

## 2. Owner rulings (2026-12-05)

1. **The search stays library-first, with the live pull as its fallback.** No change to what it does:
   it narrows the library as the creator types; a @handle not followed, or words the library has no
   match for, still put the Pull row above the grid. The field and its line now say so.
2. **"Outlier" may be on screen.** The Videos tab becomes "Outliers". Scrape and track stay off screen.
   The ban test drops "outlier" and keeps the rest.
3. **Not chips: underline tabs.** Text tabs on a hairline, the active one in ink with an ink underline.

## 3. The header

Phone, top to bottom:

```
(picture) Discover

 Outliers   Collections   Watchlist
 ━━━━━━━━────────────────────────────────

[⌕ Search outliers or a @handle       ≡]
372 outliers · videos that blew up   Most viewed
[the panel]
```

Desktop: the heading; the tabs across the column; one row with the search at the left and, on
Outliers, Filter and the order at the right; then the panel. The search leaves the heading's row, so on
both sizes it stands under the tab it searches.

- **Tabs**: a `tablist` of three `tab`s, each controlling the one `tabpanel` below. Left and Right move
  between them and select (the switch is instant, nothing is fetched); Home and End go to the ends. 44
  tall; the active tab in the foreground colour at weight 600 with a 2px underline in the foreground
  colour; the others in the secondary colour. No accent. A hairline under the row.
- **The field's placeholder follows the tab**: "Search outliers or a @handle", "Search collections",
  "Search creators you follow". Its accessible name stays "Search".
- **One line under the field says what the place is**:
  - Outliers: the count line, "372 outliers", and while nothing narrows the grid (no search, no filter)
    " · videos that blew up" after it, in the secondary colour. A search: "12 outliers". A filter: as
    before ("Comedy · 85 videos" and Clear).
  - Collections: "Outliers grouped by format, hook and edit."
  - Watchlist: "Creators you follow. Pull their best videos."

"Videos that blew up" is loose on purpose: a video's multiple is measured against the creator's average,
their followers or the niche, so "beat their creator's average" would be false for some.

## 4. Words

| Was | Now |
|---|---|
| Videos (the tab) | Outliers |
| Search, or paste a @handle | Search outliers or a @handle · Search collections · Search creators you follow |
| 372 proven videos | 372 outliers (· videos that blew up) |
| 12 proven (a watched creator) | 12 outliers |
| 372 proven videos are in the library | 372 outliers are in the library |

The other grids (a collection's page, a pull's result, a creator's page) keep "Videos" as their list's
name: they are not the Outliers tab. Home and every page outside Discover keep "proven".

## 5. Not changed

The address (`?tab=videos`; the old `outliers` still reads as it), the search's behaviour, the Pull row,
the filter and the order, the panels below the line. Library and Audience keep their chips. The
Watchlist keeps its name.

## 6. Done when

- tsc, the Discover suites and `next build` pass; the ban test passes with "outlier" allowed.
- Signed in, flag on: `/feed` at 375 and at desktop width, each tab, looked at and screenshotted; the
  tabs work with the keyboard; the Pull row still comes for an unfollowed @handle.

## 7. As built (2026-12-05): where it differs, this section wins

- The tabs are drawn at the system's semibold (540 under the new look) all three, so the selected one
  differs by colour and underline only and selecting never moves the others.
- The Watchlist line is "Creators you follow. Pull their best videos." — the drafted "… any time." was
  362 wide against 343 of room at 375 and left "time." alone on a second line (seen live).
- Measured live, signed in, on the real library (377 outliers): at 375 every placeholder and every line
  fits on one line. At 320 the Outliers placeholder is cut at "@hand…" (218 wide, 197 of room) as the old
  "Search, or paste a @handle" (208) was; both fit from 360. At 320 the Outliers line wraps whole:
  "377 outliers ·" then "videos that blew up"; the tab lines balance over two lines.
