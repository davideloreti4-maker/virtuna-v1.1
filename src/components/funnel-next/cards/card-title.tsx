import type { ReactNode } from "react";

/** The global `h2 { letter-spacing: -0.02em }` is unlayered and beats a tracking utility: set inline. */
const TRACKING = { letterSpacing: "-0.01em" } as const;

/** A funnel card's heading: 22 / 640, Inter, the ink of the page. */
export function CardTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-[22px] font-[640] leading-[28px] text-foreground" style={TRACKING}>
      {children}
    </h2>
  );
}
