/** @vitest-environment happy-dom */

/**
 * The Sources row (spec 2026-12-07-chat-step-progress §4.4): under a web answer's words and above its chips,
 * each source's site as a link to it in a new tab; none while the answer is still streaming. Reached through
 * the real `ThreadTurn`, whose constant fork picks `ThreadTurnNext` in the flag-on build.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";

afterEach(() => cleanup());

const ANSWER = "Uploads can be up to sixty minutes.";
const md = (text: string) => ({ type: "markdown", props: { text } });
const web = (...sources: { url: string; title?: string }[]) => ({ type: "web-sources", props: { sources } });
const CAMERA = { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools — TikTok Support" };

function renderTurn(props: ThreadTurnProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThreadTurn {...props} />
    </QueryClientProvider>,
  );
}

describe("the Sources row", () => {
  it("draws each site as a link to its page, in a new tab, under the words and above the chips", () => {
    const { container } = renderTurn({ userTurn: "how long can a tiktok be?", blocks: [web(CAMERA, { url: "https://www.engadget.com/x" }), md(ANSWER)] });
    const row = container.querySelector('[data-part="web-sources"]')!;
    expect(row).not.toBeNull();
    expect(row.textContent).toContain("Sources");
    const link = screen.getByRole("link", { name: /support\.tiktok\.com/ });
    expect(link).toHaveAttribute("href", CAMERA.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("support.tiktok.com");
    expect(screen.getByRole("link", { name: /engadget\.com/ })).toHaveTextContent("engadget.com");
    const words = screen.getByText(ANSWER);
    expect(words.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const chips = screen.getByTestId("followup-row");
    expect(row.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("names a link by its title when it has one", () => {
    renderTurn({ userTurn: "q", blocks: [web(CAMERA), md(ANSWER)] });
    expect(screen.getByRole("link", { name: /Camera tools — TikTok Support/ })).toBeTruthy();
  });

  it("is not drawn while the answer is still streaming", () => {
    const { container } = renderTurn({
      userTurn: "q",
      blocks: [web(CAMERA), md("Uploads can")],
      live: { skill: "chat", isStreaming: true, stages: [] },
    });
    expect(container.querySelector('[data-part="web-sources"]')).toBeNull();
  });
});
