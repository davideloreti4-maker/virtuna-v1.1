import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

/**
 * The read (spec 2026-12-06-audience-insight-first, 4.3): Attila's summary as written, at 20/28 in the
 * primary colour, then the read's interests as words, wrapping. Not a card: it is the page's lead text.
 */
const S = AUDIENCE_STRINGS;

export function ReadCard({ summary, interests }: { summary: string | null; interests: readonly string[] }) {
  return (
    <div className="px-1 py-2">
      {summary !== null && (
        <p data-part="summary" className="text-pretty break-words text-[20px] font-medium leading-7 tracking-[-0.01em] text-foreground">
          {summary}
        </p>
      )}
      {interests.length > 0 && (
        <ul aria-label={S.interests} className={summary !== null ? "mt-3 flex flex-wrap gap-1.5" : "flex flex-wrap gap-1.5"}>
          {interests.map((interest) => (
            <li key={interest} className="inline-flex h-7 min-w-0 max-w-full items-center rounded-lg bg-surface-sunken px-2.5 text-meta font-[560] text-foreground">
              <span className="truncate">{interest}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
