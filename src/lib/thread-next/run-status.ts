/**
 * run-status.ts — what the wait says (thread feel spec §4.2): the line's words from the run's kind
 * and the stages it reports, the usual length of such a run in words, and which runs draw their
 * answer's card as an outline while they wait.
 *
 * The words describe what is being done or read, never what the result will be (the ruling of
 * 2026-08-13). "Ranking" has no words: it is a sort that takes no time. "Simulating your audience" is
 * never said: no generation simulates. No counting clock: the usual length is said in round words,
 * as the video's running card says "of about a minute" (rulings 4).
 *
 * Pure: no React.
 */

/** Until a stage says more, each run's own words. */
const OWN_WORDS: Readonly<Record<string, string>> = {
  hooks: "Writing hooks",
  ideas: "Finding ideas",
  script: "Writing your script",
  remix: "Reworking the video",
  explore: "Scanning for outliers",
  account: "Reading your account",
};

/** A typed ask the router has not placed, and any run not in the table. */
const THINKING = "Thinking";

const GROUNDING = "Looking for videos on this topic";

/** The stages that speak, per run (the names the runners emit). A stage not listed keeps the words
 *  before it. The account read's two phases reach the new look's turn (loading audit L5); they race,
 *  so the later one to start speaks, and its names are already the creator's words. */
const STAGE_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  hooks: { "Finding proven outliers": GROUNDING, Generating: "Writing hooks" },
  ideas: { "Finding proven outliers": GROUNDING, Generating: "Finding ideas" },
  script: { "Finding proven outliers": GROUNDING, Generating: "Writing your script" },
  remix: { Resolving: "Getting the video", Decoding: "Working out why it worked", Adapting: "Reworking it for your audience" },
  explore: { "Pulling outliers": "Finding videos", "Scoring for your audience": "Checking them against your audience" },
  account: { "Finding your profile": "Finding your profile", "Reading your recent posts": "Reading your recent posts" },
};

/**
 * The line's words: the words of the last stage, in order, that has started (`active` or `done`)
 * and has words for this run; before any such stage, the run's own words; "Thinking" for any run
 * not in the table.
 */
export function statusWords(skill: string, stages: readonly { name: string; status: string }[]): string {
  const own = OWN_WORDS[skill];
  if (!own) return THINKING;
  const table = STAGE_WORDS[skill] ?? {};
  let words = own;
  for (const stage of stages) {
    if (stage.status !== "active" && stage.status !== "done") continue;
    const said = table[stage.name];
    if (said) words = said;
  }
  return words;
}

/** How long such a run takes from the send, in seconds, as measured on 2026-11-25 and rounded. */
export const USUAL_S: Readonly<Record<string, number>> = { hooks: 20, ideas: 30, script: 30 };

/** "about 20 s" until twice the usual length has passed, then "taking longer"; nothing for a run
 *  whose length is not known. */
export function usualNote(skill: string, elapsedS: number): string | null {
  const usual = USUAL_S[skill];
  if (usual === undefined) return null;
  return elapsedS <= 2 * usual ? `about ${usual} s` : "taking longer";
}

/** The runs that end in a card of their own draw it at once as an outline (§4.3); the others wait
 *  on the line alone. */
export function outlineOf(skill: string): "pack" | "script" | "remix" | "account" | null {
  switch (skill) {
    case "hooks":
    case "ideas":
      return "pack";
    case "script":
      return "script";
    case "remix":
      return "remix";
    case "account":
      return "account";
    default:
      return null;
  }
}

/**
 * The words of an in-thread field's wait (an `input-request` the chat put in the thread, loading
 * audit L7). A run this table speaks for (remix, explore, account) says its usual words; any other
 * says the name of the stage it is in, which for these runs is already written for the creator
 * ("Watching it frame by frame", "Predicting the outcome"): the latest stage that started, else the
 * plan's first step, else "Thinking".
 */
export function fieldWaitWords(
  skill: string,
  stages: readonly { name: string; status: string }[],
  plan?: readonly string[],
): string {
  if (STAGE_WORDS[skill]) return statusWords(skill, stages);
  let words: string | null = null;
  for (const stage of stages) if (stage.status === "active" || stage.status === "done") words = stage.name;
  return words ?? plan?.[0] ?? THINKING;
}
