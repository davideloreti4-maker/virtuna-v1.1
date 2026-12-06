/** @vitest-environment happy-dom */
/**
 * Audience at every width (spec 2026-12-06-audience-insight-first, section 4): one column of 720, the DOM in
 * reading order, the inner layouts by the body's own width (container queries). Real fixtures, the real model.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import type { AudiencePage } from "@/lib/audience-next/audience-model";
import { useShellStore } from "@/stores/shell-store";

import { AudienceScreen, type AudienceScreenProps } from "../audience-screen";

afterEach(() => {
  cleanup();
  useShellStore.setState({ pushedTitle: "" });
});

const OWN = DEV_PAGES.own.page;
const props = (page: AudiencePage, over: Partial<AudienceScreenProps> = {}): AudienceScreenProps => ({
  state: { kind: "audience", page },
  pushed: true,
  focus: null,
  onPickGroup: vi.fn(),
  onTry: vi.fn(),
  onIdeas: vi.fn(),
  onRetry: vi.fn(),
  ...over,
});
const names = () => Array.from(document.querySelectorAll("[data-block]")).map((b) => b.getAttribute("data-block"));

describe("Audience: one column, reading order", () => {
  it("a read: identity, read, texts, actions, groups, videos", () => {
    const texts = { works: { first: "Hooks mid-action.", rest: null }, flat: { first: "Slow intros.", rest: null } };
    render(<AudienceScreen {...props({ ...OWN, summary: "A made-up crowd.", interests: ["Magic"], texts })} />);
    expect(names()).toEqual(["identity", "read", "texts", "actions", "groups", "videos"]);
  });

  it("no read: the groups come right after the identity", () => {
    const page: AudiencePage = { ...OWN, summary: null, interests: [], texts: { works: null, flat: null }, ideasPrompt: null };
    render(<AudienceScreen {...props(page)} />);
    expect(names()).toEqual(["identity", "groups", "actions", "videos"]);
  });

  it("the column is 720 and centred; the body is a container", () => {
    render(<AudienceScreen {...props(OWN)} />);
    const body = document.querySelector("[data-audience-body]")!;
    expect(body).toHaveClass("flex", "flex-col", "gap-3");
    expect(body.parentElement).toHaveClass("@container");
    expect(document.querySelector('[data-testid="audience-next"] > div')).toHaveClass("max-w-[720px]", "mx-auto");
  });

  it("pushed on a desk: a back link to the overview and the audience's name as the h1", () => {
    render(<AudienceScreen {...props(OWN)} />);
    const back = document.querySelector<HTMLAnchorElement>('[data-part="back"]')!;
    expect(back.getAttribute("href")).toBe("/audience");
    expect(back).toHaveClass("max-md:hidden");
    expect(document.querySelector("h1")!.textContent).toBe(OWN.name);
  });

  it("a read standing in for the page keeps to a column of 560 (the new audience page's)", () => {
    render(<AudienceScreen {...props(OWN, { building: <p>the building view</p> })} />);
    const view = screen.getByText("the building view");
    expect(view.parentElement).toHaveClass("max-w-[560px]");
    expect(document.querySelector("[data-audience-body]")).toBeNull();
  });

  it("loading: the outline in the same order", () => {
    render(<AudienceScreen {...props(OWN, { state: { kind: "loading" } })} />);
    expect(names()).toEqual(["identity", "read", "actions", "groups"]);
  });
});
