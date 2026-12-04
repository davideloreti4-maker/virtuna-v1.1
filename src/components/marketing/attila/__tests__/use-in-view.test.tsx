/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { useRef } from "react";
import { useInView } from "../use-in-view";

let cb: IntersectionObserverCallback = () => {};
vi.stubGlobal("IntersectionObserver", class { constructor(c: IntersectionObserverCallback) { cb = c; } observe() {} disconnect() {} unobserve() {} takeRecords() { return []; } root = null; rootMargin = ""; thresholds = []; });

function Probe() { const r = useRef<HTMLDivElement>(null); const v = useInView(r); return <div ref={r}>{v ? "in" : "out"}</div>; }

describe("useInView", () => {
  it("follows the observer", () => {
    render(<Probe />);
    expect(screen.getByText("out")).toBeTruthy();
    act(() => cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(screen.getByText("in")).toBeTruthy();
  });
});
