/**
 * The answer's heading (new look). Owner ruling 2026-12-04 (spec
 * `2026-12-04-home-newchat-chat-mark-design.md` §5): no visible name and no brand mark above an
 * answer any more. The chat's presence is the audience mark (`audience-mark.tsx`): working beside the
 * status words and under streaming text, resting under the latest answer.
 *
 * The turn keeps its `<h2>` "Attila", visually hidden: heading navigation still lands on each answer
 * (the F-14 heading contract), and the name is said once, by a screen reader, not drawn on every turn.
 * Superseded: spec 2026-11-20 §4.4's label (the coral mark and the word above each answer).
 */

/** The answer's heading: the turn's `<h2>`, read but not drawn. */
export function AssistantLabel() {
  return <h2 className="sr-only">Attila</h2>;
}

/** An answer: its hidden heading, then its parts (card, sentence, chips) 12 apart, 14 from md. */
export function NextAssistantTurn({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:gap-3.5">
      <AssistantLabel />
      {children}
    </div>
  );
}
