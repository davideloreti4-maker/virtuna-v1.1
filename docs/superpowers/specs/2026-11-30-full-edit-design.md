# The full edit: design

2026-11-30. The owner's direction, in his words: "the editor is not that valuable yet … build the tool for
qwen same as when i use claude with remotion it can also make a perfect cut and edited video with
animations", then on the probe of 2026-11-26 "qwen4 max is good but we need it to be on the claude style",
then "its just important that we have custom input for users and input from reference or remix", and on
B-roll and sounds: "that was my whole point to have qwen … have the same tools and access as claude would
for a user".

This replaces, for new edits, the first cut built from a fixed menu of operations
(`2026-11-21-edit-agent-design.md`) and the rule "no animation by default" (A1 of
`2026-11-25-custom-animations-design.md`). Edits made before it keep working as they are.

## 1. What a creator gets

1. **Start.** They give the take (one or more files) and, if they want:
   - **what they want**, in their own words ("punchy, a title at the start, show the three steps");
   - **a look**: the house look (default), a reference video (a TikTok link or a file), or their own words;
   - **a remix to follow**: one of their Maven remixes, so the edit follows that video's beats and texts;
   - **extra clips**: screen recordings or other shots of their own, to cut in.
2. **Wait, told what is happening.** "Cutting your take…", "Finding B-roll…", "Animating…", "Checking it
   on your video…". About 2 to 4 minutes.
3. **Watch.** A finished, animated edit plays: cuts, captions, cards, B-roll, sound effects. One line says
   what was made.
4. **Ask for a change** in the same field ("bigger captions", "no B-roll at the start"). About 1 to 3
   minutes each. Undo goes back one version.
5. **Export.** The file shows the same frames as the preview, at 1080 x 1920.

What the creator never does: choose a template, set keyframes, place boxes, search for clips.

## 2. Decisions

| | Decision | Why |
|---|---|---|
| F1 | The model writes the whole edit as one Remotion file (React + TypeScript): `export const DURATION`, `export const Video`. | The probe of 2026-11-26: qwen4-max wrote such a file close to a hand-made reference; a fixed menu of operations cannot make a cut like it. |
| F2 | Model: `qwen4-max`, thinking on, answers up to 32,000 tokens. | `qwen3.7-flash` failed the probe three times on code errors; qwen4-max passed. |
| F3 | The house style is a written guide (`style.md` of the probe, moved into the repo) sent with every call. | The probe: the same model without it made a generic "AI video"; with it, close to the reference. |
| F4 | The file's code never runs in the app or the creator's browser. It is bundled and drawn only in a sandbox: no secrets, no network, its own files copied in. | It is code a model wrote for a stranger's request. |
| F5 | A static check before the sandbox: imports only from `react` and `remotion`; no `fetch`, `eval`, `Function`, `import()`, `require`, `process`, `globalThis`, `window.open`, `XMLHttpRequest`, `WebSocket`; media only through `staticFile()` of a file on offer. | A second wall, and a cheap early fault to send back. |
| F6 | Every edit goes through a look-and-fix loop: write → check → bundle and draw 6 frames → the model looks at them with the measured faults → fix. At most 3 rounds. | The probe: the frames fixed what the code alone did not show. The editor's own trial (A9 of the animations design) found the same. |
| F7 | All media the file may use is chosen and fetched **before** the file is written, by tools the server runs; the model gets a list of ready files, each with one line saying what it is. | The sandbox has no network (F4). It is also how licences stay in our hands: only files from licensed sources reach the list. |
| F8 | The preview is a rendered video (720p), not a live player. | F4; and it is exactly what the export will show. |
| F9 | A change is the model editing its own file: it gets the current file, the request and, when the video was paused, that moment's frame; it answers with the whole new file, through the same check and loop. | One way of making and changing; no second system to keep in step. |
| F10 | Each version is a row (`edit_turns`): the file, the files it uses, the preview's key, the sentence. Undo = the row before. | Versions, undo and the chat card work as they do for every other edit. |
| F11 | When a full edit fails 3 rounds, the creator gets today's quick cut with one plain sentence. One retry on a model timeout. A ceiling of tokens per job. | Nobody waits 4 minutes for nothing. |
| F12 | Until the eval passes (§9) only the accounts in `EDIT_CREATORS` get it. | The owner watches it before users do. |

## 3. The inputs, and which wins

All are optional except the take, and all combine. When two disagree, the earlier in this list wins:

1. **The creator's own words.** Followed first, even against the house look.
2. **A remix to follow** (structure). The source's beats (`BlueprintBeat`: role, times, spoken, on-screen
   text, visual event) and the creator's adapted lines (`AdaptedBeat`). The edit takes the beats' order,
   lengths and on-screen texts; a beat's visual event becomes a B-roll need (§4.3).
3. **A look**: a reference video read into a style (`StyleProfile` of `style/reference.ts`: its measured
   pace, cuts, text and the judgement of its look), or the creator's words for a look. Either replaces the
   house look's choices where it speaks, and the house look fills the rest. The reference itself is
   still dropped after it is read (X96); only its style reaches the model.
4. **The house look** (`style.md`).
5. **The take's facts**, which are never overridden: the words with their times, the pauses, where the face
   and the mouth are over time (`faces.py`), the text already in the picture (`text.py`), the scene changes.

## 4. The tools (what the server fetches before the file is written)

The model first answers a short **plan** (one call, JSON): the cut it intends, and the media it needs, each
need as `{ at: word range, kind: "sound" | "clip" | "stock", what: "hands typing on a laptop" }`. The server
then fills each need from the tools below, and the write call gets the files that came back. A need no tool
fills is dropped, and the model is told so.

### 4.1 The sound kit

About 30 short sounds: whoosh, swoosh, pop, click, ding, riser, typing, camera shutter, soft hit, page turn.
Each from a library whose licence allows use in creators' videos without credit (checked and written down
per file before it is added), levelled to one loudness, stored with the worker's kit, listed with one line
and its length. The model places them on cuts, cards and highlighted words; the style guide gets a rule for
them (quiet, at most one at a time, never under a spoken word's start).

### 4.2 The creator's own clips

Files they add at the start or later. Each is analysed as a take is, plus one line saying what is in it
(a cheap vision call on a few frames: "screen recording of a phone app, scrolling a list"). The model cuts
them in where they match what is said.

### 4.3 Stock B-roll

For each `stock` need: search a stock library with a licence for this use (Pexels first: free, portrait
results, short clips) → draw one still of each of the top 4 results → the model picks one or none by
looking at them → the picked clip is downloaded (720p for the preview, 1080p for the export) and trimmed to
the need. At most 4 stock clips per edit. The stock library's API key lives in the worker's secret, never in
the app.

### 4.4 Not in this design

Music (the rights to the sounds creators want are TikTok's own; the export screen says to add a trending
sound when posting), AI-generated clips, web pages or logos from the internet, a live player.

## 5. The job (on the worker)

A new job kind, `compose`, on Modal beside `analyse` and `render`:

1. Read the take's analysis, the inputs of §3 and the kit's list.
2. **Plan** call (qwen4-max), then the tools of §4 fill the files.
3. **Write** call: the house style, the inputs, the files on offer → one `tsx` file.
4. **Check** (F5). A fault goes back to the model as the next round.
5. **Sandbox**: a Modal sandbox with no secrets and no network gets the file, the bundle's fixed parts
   (an entry that registers the composition, `react`, `remotion`) and the files; it bundles and draws 6
   frames. A build or render error goes back to the model as the next round.
6. **Measure** the 6 frames against the take's facts: text over the face box or the mouth, text outside the
   frame, two cards at once, captions missing while words are spoken. The frames and these faults go to the
   model: it answers `DONE` or a whole new file (back to 4).
7. **Preview**: the last good file rendered at 720p in the sandbox, into R2; the version row written.

The model calls run on the worker, not in the app: a job takes minutes, past the app's function limits.
The model key goes into the worker's secret. The stage of each step is written to the job row, as the
analysis does today, for the start screen's progress lines.

The export renders the version's file at 1080p in the same kind of sandbox, then through the existing
finish step (loudness levelling, cover frame).

## 6. The screens

- **Editor start screen**: the take picker as today, then one field "What you want" and two rows:
  **Look** (House · Reference · In my words) and **Follow a remix** (the creator's remixes, newest first).
  **Add clips** under the take. One button: **Make my edit**.
- **Chat remix card**: a button **Edit my take** opens the editor with that remix already chosen.
- **Edit page**: the rendered preview plays in the existing player frame; the field "Ask for a change";
  Undo / Redo; Export. While a job runs, the stage line and a time left estimate.
- Nothing on these screens names a file, a tool or code. Sentences say what was done in the creator's terms.

## 7. Failure and limits

- 3 rounds without a good file → the quick cut (today's first cut) and "I couldn't finish the full edit
  this time, here is a clean cut of your take."
- A tool that fails (stock search down, a clip that will not download) drops its need; the edit goes on.
- A model timeout is retried once; a second fails the round.
- Each job has a ceiling of model tokens (set from the eval's measures) and of sandbox minutes; reaching it
  ends the loop with the last good file, or the quick cut if there is none.
- The sandbox: CPU, memory and time limits; its files are deleted when it ends.

## 8. Cost

To be measured in the eval, per edit and per change: model tokens, stock calls, sandbox and render
minutes. Expected order of magnitude from the probe: a few tens of cents per full edit. The price to the
creator was set on 2026-11-25 (5 credits for the first export, 1 after) and is not changed here.

## 9. Before users get it

- **The eval**: at least 10 real takes and requests (with and without a reference, a remix, clips), run
  end to end. The owner watches each and marks it "would post", "needs a fix" or "bad". It opens past
  `EDIT_CREATORS` when at least 7 of 10 are "would post" and none has text over the face.
- **Tests** that run the real thing where it can be run: the static check against files that must pass and
  files that must be refused; the sandbox refusing a network call and seeing no secret; the measure of
  frames against a known face box; the plan's needs filled and dropped; the version rows and undo; the
  fallback to the quick cut. Model calls are recorded once and replayed only where a live call cannot be
  made in a test.

## 10. Order of building

1. The compose job with the house look and the creator's words only (§3.1, 3.4, 3.5), the check, the
   sandbox, the loop, the preview, the version rows. The eval's first half on it.
2. The sound kit (§4.1) and the creator's clips (§4.2).
3. Stock B-roll (§4.3).
4. Reference and remix inputs (§3.2, 3.3) and the remix card's button.
5. Changes (F9), export at 1080p, the eval's second half, then the opening past `EDIT_CREATORS`.
