/** @vitest-environment happy-dom */
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  FUNNEL_SINK,
  __resetFunnel,
  setFunnelSink,
  type FunnelEvent,
  type FunnelPayload,
} from "@/lib/analytics/funnel-events";
import { AttilaLanding } from "../landing";
import { LandingView } from "../landing-view";

let prevSink: typeof FUNNEL_SINK;
let prevUrl: string;
let seen: { event: FunnelEvent; payload: FunnelPayload }[];

beforeEach(() => {
  prevSink = FUNNEL_SINK;
  prevUrl = window.location.pathname + window.location.search + window.location.hash;
  __resetFunnel();
  seen = [];
  setFunnelSink((e) => {
    seen.push({ event: e.event, payload: e.payload });
  });
});

afterEach(() => {
  cleanup();
  __resetFunnel();
  setFunnelSink(prevSink);
  history.replaceState(null, "", prevUrl);
});

const views = () => seen.filter((e) => e.event === "landing_view");

describe("LandingView", () => {
  it("emits one landing_view with ref and src from the address", () => {
    history.replaceState(null, "", "/?ref=AB&src=tt");
    render(<LandingView />);
    expect(views()).toEqual([{ event: "landing_view", payload: { ref: "AB", src: "tt" } }]);
  });

  it("leaves out a key the address does not carry", () => {
    history.replaceState(null, "", "/?src=tt");
    render(<LandingView />);
    expect(views()).toStrictEqual([{ event: "landing_view", payload: { src: "tt" } }]);
  });

  it("sends an empty payload with no query", () => {
    history.replaceState(null, "", "/");
    render(<LandingView />);
    expect(views()).toStrictEqual([{ event: "landing_view", payload: {} }]);
  });

  it("fires once under StrictMode's double effect and on a re-render", () => {
    history.replaceState(null, "", "/?ref=AB");
    const { rerender } = render(
      <StrictMode>
        <LandingView />
      </StrictMode>,
    );
    rerender(
      <StrictMode>
        <LandingView />
      </StrictMode>,
    );
    expect(views()).toHaveLength(1);
  });

  it("is mounted by the landing", () => {
    history.replaceState(null, "", "/?ref=AB&src=tt");
    render(<AttilaLanding />);
    expect(views()).toEqual([{ event: "landing_view", payload: { ref: "AB", src: "tt" } }]);
  });
});
