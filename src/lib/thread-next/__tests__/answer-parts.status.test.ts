import { describe, expect, it } from "vitest";
import { partsOf } from "@/lib/thread-next/answer-parts";

const A = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const B = "7d1f2e3a-1111-4222-8333-944455566677";
const status = (s: string, turnId: string) => ({ type: "turn-status", props: { status: s, turnId } });
const md = (text: string) => ({ type: "markdown", props: { text } });

describe("partsOf — turn-status", () => {
  it("a stopped turn shows its prose and a Stopped line", () => {
    expect(partsOf([md("Post three times"), status("stopped", A)])).toEqual([
      { kind: "text", index: 0, text: "Post three times" },
      { kind: "status", index: 1, status: "stopped", turnId: A, resumable: false },
    ]);
  });

  it("a cut-off turn is resumable until a later resumed marker names it", () => {
    const open = partsOf([md("Part"), status("cut-off", A)]);
    expect(open.at(-1)).toMatchObject({ kind: "status", status: "cut-off", resumable: true });
    const done = partsOf([md("Part"), status("cut-off", A), status("resumed", A), md("the rest")]);
    expect(done.filter((p) => p.kind === "status")).toEqual([{ kind: "status", index: 1, status: "cut-off", turnId: A, resumable: false }]);
  });

  it("only the last open cut-off in the turn is resumable", () => {
    const parts = partsOf([status("cut-off", A), status("resumed", A), md("more"), status("cut-off", B)]);
    expect(parts.filter((p) => p.kind === "status").map((p) => (p as { resumable: boolean }).resumable)).toEqual([false, true]);
  });
});
