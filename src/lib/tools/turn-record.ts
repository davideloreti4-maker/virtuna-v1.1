/**
 * turn-record.ts — what the chat route actually streamed in one turn, so any exit can save exactly
 * that (turn durability spec §4.3). Done turns keep today's assembly; this serves Stop, errors and
 * the soft deadline, where the loop may never return. Like the done path, it saves only the prose
 * after the first card (F-1).
 *
 * Fed from the route's own frame callbacks: `onToken` fires after the artefact and dash guards, so
 * the prose here is what reached the creator's screen. Skill-run cards are saved by the loop at
 * delivery (`persistRun`); `runPersisted` marks them so they are not written twice.
 */
import { turnStatusBlock } from "@/lib/tools/blocks";
import { capRunawayProse, stripLeakedReasoning } from "@/lib/tools/reasoning-leak";
import { deriveRowId } from "@/lib/threads/turn-ids";

export class TurnRecord {
  private prose = "";
  private blocks: unknown[] = [];
  private persisted = new Set<unknown>();
  private skills: string[] = [];
  /**
   * A resume's inheritance: the skills its cut-off turn (and that turn's own ancestors) delivered. Kept
   * apart from `skills`, which are this turn's own runs and drive the prose's origin; a cut-off row
   * lists both, so resuming a resume still binds none of them (spec §4.5).
   */
  private readonly inherited: readonly string[];

  constructor(opts: { inheritedSkills?: readonly string[] } = {}) {
    this.inherited = opts.inheritedSkills ?? [];
  }

  /** The turn's prose answers the creator's side question (a routed run with `alsoAnswer`, CHAT_ROUTER). */
  private sideAnswer = false;

  /** Set by the route once the router decided a run whose message also asks a question: the saved prose is marked. */
  markSideAnswer(): void {
    this.sideAnswer = true;
  }

  text(delta: string): void {
    this.prose += delta;
  }

  /**
   * Where the prose stood when the first card landed (F-1, the loop's `postCardText`): the words before a
   * card are its narration, which the done path does not save and the new look drops when the card lands
   * (step progress spec §4.5), so a stopped or cut-off turn reloads as the screen showed it. Null until a card.
   */
  private cardAt: number | null = null;

  private markCard(): void {
    if (this.cardAt === null) this.cardAt = this.prose.length;
  }

  block(b: unknown): void {
    if ((b as { type?: unknown } | null)?.type === "composed-card") this.markCard();
    if (!this.persisted.has(b)) this.blocks.push(b);
  }

  runPersisted(blocks: unknown[], skillKey?: string): void {
    if (blocks.length > 0) this.markCard();
    for (const b of blocks) this.persisted.add(b);
    if (skillKey && !this.skills.includes(skillKey)) this.skills.push(skillKey);
  }

  /** Rows for a turn that did not simply finish, in reload order: blocks, prose, status. */
  rowsFor(exit: "stopped" | "cut-off", turnId: string): Array<{ id: string; blocks: unknown[] }> {
    const rows: Array<{ id: string; blocks: unknown[] }> = [];
    if (this.blocks.length > 0) rows.push({ id: deriveRowId(turnId, "blocks"), blocks: [...this.blocks] });
    const prose = this.cardAt === null ? this.prose : this.prose.slice(this.cardAt);
    const text = capRunawayProse(stripLeakedReasoning(prose)).trim();
    if (text.length > 0) {
      // Same rule as the route's done-turn assembly: any blocks this turn (streamed here or saved by a
      // run, with or without a skill key) make the prose reload inside the chat-agent stream.
      const producedBlocks = this.blocks.length > 0 || this.persisted.size > 0 || this.skills.length > 0;
      rows.push({
        id: deriveRowId(turnId, "text"),
        blocks: [
          {
            type: "markdown",
            props: producedBlocks
              ? { text, origin: "chat-agent", ...(this.sideAnswer ? { sideAnswer: true } : {}) }
              : { text },
          },
        ],
      });
    }
    rows.push({
      id: deriveRowId(turnId, "status"),
      blocks: [
        exit === "cut-off"
          ? turnStatusBlock("cut-off", turnId, [...new Set([...this.inherited, ...this.skills])])
          : turnStatusBlock("stopped", turnId),
      ],
    });
    return rows;
  }
}
