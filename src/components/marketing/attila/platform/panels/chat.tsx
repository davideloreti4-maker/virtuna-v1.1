/* The app's chat, as the Make it yours and strategist panels draw it: Attila's signature, and the two icons. */
import { cn } from "@/lib/utils";

const MARK_D =
  "M50.00 91.50 Q44.99 69.59 39.04 52.08 Q38.40 50.20 37.09 48.70 Q24.90 34.80 8.43 19.50 Q31.07 26.47 50.00 30.10 Q68.93 26.47 91.57 19.50 Q75.10 34.80 62.91 48.70 Q61.60 50.20 60.96 52.08 Q55.01 69.59 50.00 91.50 Z";

/** "Attila", as the app's chat signs an answer: the mark (coral) and the name. */
export function Who() {
  return (
    <p className="ch-m">
      <svg className="amk" viewBox="8.43 19.5 83.14 72" aria-hidden="true">
        <path fill="currentColor" d={MARK_D} />
      </svg>
      <b>Attila</b>
    </p>
  );
}

/** A message she sent, on the right. */
export function Said({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn("ch-u", className)}>
      <span>{children}</span>
    </p>
  );
}

export const SIM_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12h4l2.2-4.5 4.2 9 2.2-4.5H21" />
  </svg>
);

export const SEND_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);
