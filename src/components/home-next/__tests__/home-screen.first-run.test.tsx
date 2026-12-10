/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { HomeScreen, type HomeScreenProps } from "../home-screen";

afterEach(cleanup);

const props = (over: Partial<HomeScreenProps> = {}): HomeScreenProps => ({
  greeting: "Good afternoon, Sierra.",
  field: <div data-testid="field" />,
  activeSkill: null,
  onPickSkill: vi.fn(),
  onClearSkill: vi.fn(),
  onFill: vi.fn(),
  onUpload: vi.fn(),
  recent: [],
  onOpenThread: vi.fn(),
  recentOnDesktop: false,
  remixes: <div data-testid="carousel" />,
  ...over,
});

describe("HomeScreen, the first run", () => {
  it("the face and the status line in the greeting's row; the first Test card in the carousel's place", () => {
    render(
      <HomeScreen
        {...props({
          firstRun: { face: <span data-testid="ring-face" />, status: <span data-testid="status">Building your audience</span>, card: <div data-testid="first-test" /> },
        })}
      />,
    );
    expect(screen.getByRole("heading", { name: "Good afternoon, Sierra." })).toBeTruthy();
    expect(screen.getByTestId("status")).toBeTruthy();
    expect(screen.getAllByTestId("ring-face").length).toBeGreaterThan(0);
    expect(screen.getByTestId("first-test")).toBeTruthy();
    expect(screen.queryByTestId("carousel")).toBeNull();
    // The skills card stays.
    expect(screen.getByText("Explore")).toBeTruthy();
  });

  it("on a phone the first-run page centres only what fits and is the room the result's tiles ask about; the usual Home's is not", () => {
    const { container, unmount } = render(<HomeScreen {...props({ firstRun: { face: null, status: null, card: null } })} />);
    const page = () => container.querySelector<HTMLElement>('[data-part="page"]')!.className.split(" ");
    expect(page()).toEqual(expect.arrayContaining(["max-md:justify-center-safe", "max-md:[container-type:size]", "max-md:[container-name:first-run-page]"]));
    expect(page()).not.toContain("max-md:justify-center");
    unmount();
    const usual = render(<HomeScreen {...props()} />).container.querySelector<HTMLElement>('[data-part="page"]')!.className.split(" ");
    expect(usual).toContain("max-md:justify-center");
    expect(usual.join(" ")).not.toMatch(/first-run-page|justify-center-safe/);
  });

  it("the usual Home without it; the confirm line over the field when given", () => {
    render(<HomeScreen {...props({ aboveField: <p>Confirm your email to keep your account</p> })} />);
    expect(screen.getByTestId("carousel")).toBeTruthy();
    expect(screen.queryByTestId("first-test")).toBeNull();
    expect(screen.getByText("Confirm your email to keep your account")).toBeTruthy();
  });
});
