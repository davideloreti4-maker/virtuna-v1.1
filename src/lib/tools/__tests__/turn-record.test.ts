import { describe, expect, it } from "vitest";
import { TurnRecord } from "@/lib/tools/turn-record";
import { deriveRowId } from "@/lib/threads/turn-ids";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const card = { type: "hook-card", props: { hookLine: "x" } };
const sources = { type: "corpus-references", props: { sources: [] } };

describe("TurnRecord", () => {
  it("writes what streamed, minus the runs already saved, then the prose, then the status", () => {
    const r = new TurnRecord();
    r.text("Checking the library. ");
    r.block(sources);
    r.runPersisted([card], "hooks");
    r.block(card); // the loop streams the run's cards after saving them
    r.text("Five hooks are up.");
    const rows = r.rowsFor("cut-off", TURN);
    expect(rows.map((x) => x.id)).toEqual([deriveRowId(TURN, "blocks"), deriveRowId(TURN, "text"), deriveRowId(TURN, "status")]);
    expect(rows[0]!.blocks).toEqual([sources]);
    // F-1 (step progress §4.5): the words before the card are its narration; the done path drops them too.
    expect(rows[1]!.blocks).toEqual([{ type: "markdown", props: { text: "Five hooks are up.", origin: "chat-agent" } }]);
    expect(rows[2]!.blocks).toEqual([{ type: "turn-status", props: { status: "cut-off", turnId: TURN, deliveredSkills: ["hooks"] } }]);
  });

  it("a Stop before any word writes only the status, and a stopped turn lists no skills", () => {
    const rows = new TurnRecord().rowsFor("stopped", TURN);
    expect(rows).toEqual([{ id: deriveRowId(TURN, "status"), blocks: [{ type: "turn-status", props: { status: "stopped", turnId: TURN } }] }]);
  });

  it("drops leaked reasoning from what it writes", () => {
    const r = new TurnRecord();
    r.text("The user wants hooks. Let me think.</think>Here is the answer.");
    const rows = r.rowsFor("stopped", TURN);
    expect(JSON.stringify(rows)).not.toContain("</think>");
    // stripLeakedReasoning keeps only what follows an orphaned close: the answer, not the monologue.
    expect(rows[0]!.blocks).toEqual([{ type: "markdown", props: { text: "Here is the answer." } }]);
  });

  it("a resume's cut-off lists what it inherited and what it delivered, once each; its prose origin is its own", () => {
    const r = new TurnRecord({ inheritedSkills: ["hooks", "ideas"] });
    r.text("Picking up.");
    expect(r.rowsFor("cut-off", TURN)).toEqual([
      // Nothing ran in THIS turn, so its prose is plain, not part of a chat-agent stream.
      { id: deriveRowId(TURN, "text"), blocks: [{ type: "markdown", props: { text: "Picking up." } }] },
      { id: deriveRowId(TURN, "status"), blocks: [{ type: "turn-status", props: { status: "cut-off", turnId: TURN, deliveredSkills: ["hooks", "ideas"] } }] },
    ]);
    r.runPersisted([card], "hooks");
    r.runPersisted([card], "script");
    const status = r.rowsFor("cut-off", TURN).at(-1)!.blocks[0] as { props: { deliveredSkills: string[] } };
    expect(status.props.deliveredSkills).toEqual(["hooks", "ideas", "script"]);
    // A stopped turn is not resumable, so it lists nothing.
    expect(r.rowsFor("stopped", TURN).at(-1)!.blocks[0]).toEqual({ type: "turn-status", props: { status: "stopped", turnId: TURN } });
  });

  it("prose after a saved run without a skill key still reloads as part of the chat-agent stream", () => {
    const r = new TurnRecord();
    r.runPersisted([card]);
    r.block(card);
    r.text("Done.");
    const rows = r.rowsFor("cut-off", TURN);
    expect(rows.map((x) => x.id)).toEqual([deriveRowId(TURN, "text"), deriveRowId(TURN, "status")]);
    expect(rows[0]!.blocks).toEqual([{ type: "markdown", props: { text: "Done.", origin: "chat-agent" } }]);
  });

  it("a composed card drops the words before it, as the screen and the done path do (F-1)", () => {
    const r = new TurnRecord();
    r.text("Here is the comparison:");
    r.block({ type: "composed-card", props: {} });
    r.text("\n\nLead with the cost.");
    const text = r.rowsFor("stopped", TURN).find((x) => x.id === deriveRowId(TURN, "text"))!;
    expect(text.blocks).toEqual([{ type: "markdown", props: { text: "Lead with the cost.", origin: "chat-agent" } }]);
  });

  it("a turn with no card keeps all its prose, sources rows and all", () => {
    const r = new TurnRecord();
    r.text("Checking. ");
    r.block(sources);
    r.block({ type: "web-sources", props: { sources: [{ url: "https://a.com" }] } });
    r.text("It is sixty minutes.");
    const text = r.rowsFor("cut-off", TURN).find((x) => x.id === deriveRowId(TURN, "text"))!;
    expect(text.blocks).toEqual([{ type: "markdown", props: { text: "Checking. It is sixty minutes.", origin: "chat-agent" } }]);
  });
});
