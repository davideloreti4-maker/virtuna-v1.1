/**
 * skill-dispatch-source.test.ts — a chat-dispatched hooks or script run on a carried line stays on
 * the video that line was built on, and every generator's source reaches the route's `source` frame.
 *
 * Own file for the same reason as skill-dispatch-live-scrape.test.ts: the runner mocks would leak
 * into the hermetic dispatcher suite. The runners are the boundary here; what is under test is the
 * seam's mapping from the route's context onto the runner inputs.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { runIdeasPipeline } from "@/lib/tools/runners/ideas-runner";
import { runHooksPipeline } from "@/lib/tools/runners/hooks-runner";
import { runScriptPipeline } from "@/lib/tools/runners/script-runner";
import { SKILL_TOOLS, type SkillRunContext } from "@/lib/tools/skill-dispatch";

vi.mock("@/lib/tools/runners/ideas-runner", () => ({
  runIdeasPipeline: vi.fn(async () => ({ blocks: [], warnings: [] })),
}));
vi.mock("@/lib/tools/runners/hooks-runner", () => ({
  runHooksPipeline: vi.fn(async () => ({ blocks: [], warnings: [] })),
}));
vi.mock("@/lib/tools/runners/script-runner", () => ({
  runScriptPipeline: vi.fn(async () => ({ blocks: [], warnings: [] })),
}));

const toolNamed = (name: string) => SKILL_TOOLS.find((t) => t.name === name)!;
const inputOf = (fn: unknown) => (fn as ReturnType<typeof vi.fn>).mock.calls[0]![0] as Record<string, unknown>;

function ctx(over: Partial<SkillRunContext> = {}): SkillRunContext {
  return { platform: "tiktok", profileRow: null, audience: null, ...over };
}

beforeEach(() => vi.clearAllMocks());

describe("the chain keeps its video", () => {
  for (const [tool, pipeline] of [
    ["generate_hooks", runHooksPipeline],
    ["write_script", runScriptPipeline],
  ] as const) {
    it(`${tool}: a carried line runs on the video the thread says it was built on`, async () => {
      const anchorSourceId = vi.fn((anchor: string) => (anchor === "I spent $40 on meal prep." ? "td-1" : null));
      const onSource = vi.fn();
      await toolNamed(tool).run({ topic: "meal prep", anchor: "I spent $40 on meal prep." }, ctx({ anchorSourceId, onSource }));

      expect(anchorSourceId).toHaveBeenCalledWith("I spent $40 on meal prep.");
      expect(inputOf(pipeline).sourceId).toBe("td-1");
      expect(inputOf(pipeline).onSource).toBe(onSource);
    });

    it(`${tool}: no carried line → no lookup, the run picks its own`, async () => {
      const anchorSourceId = vi.fn(() => "td-1");
      await toolNamed(tool).run({ topic: "meal prep" }, ctx({ anchorSourceId }));

      expect(anchorSourceId).not.toHaveBeenCalled();
      expect(inputOf(pipeline).sourceId).toBeNull();
    });

    it(`${tool}: a route with no lookup wired → no pin`, async () => {
      await toolNamed(tool).run({ topic: "meal prep", anchor: "I spent $40 on meal prep." }, ctx());
      expect(inputOf(pipeline).sourceId).toBeNull();
    });
  }

  it("generate_ideas: its source reaches the route too", async () => {
    const onSource = vi.fn();
    await toolNamed("generate_ideas").run({ topic: "meal prep" }, ctx({ onSource }));
    expect(inputOf(runIdeasPipeline).onSource).toBe(onSource);
  });
});
