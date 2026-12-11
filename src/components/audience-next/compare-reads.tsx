import { Card } from "@/components/ui/card";
import type { CompareSide, SharedInterests } from "@/lib/audience-next/compare-model";
import { AUDIENCE_STRINGS, interestLine, onlyOf } from "@/lib/audience-next/audience-words";

import { Face } from "./face";

/**
 * Compare's reads (spec 2026-12-06-audience-insight-first, section 6): a row per text both reads can have
 * (In a sentence, What works with them, What falls flat), each side's text as written or a dash (a screen
 * reader hears "Nothing yet"), then the interests both have and each side's own. From a container of 640 a
 * row reads across (label, left, right); narrower, each side's text is led by its face and name.
 */
const S = AUDIENCE_STRINGS;

function Cell({ side, text }: { side: CompareSide; text: string | null }) {
  return (
    <div className="mt-2 flex min-w-0 gap-2.5 @min-[640px]:mt-0">
      <span className="shrink-0 @min-[640px]:hidden">
        <Face face={side.face} size={22} />
      </span>
      <p className="min-w-0 break-words text-ui text-foreground">
        <span className="mr-1 font-[600] @min-[640px]:sr-only">{side.name}</span>{" "}
        {text ?? (
          <>
            <span aria-hidden>{S.noText}</span>
            <span className="sr-only">{S.noTextSpoken}</span>
          </>
        )}
      </p>
    </div>
  );
}

export function CompareReads({ a, b, shared }: { a: CompareSide; b: CompareSide; shared: SharedInterests }) {
  const rows = [
    { key: "sentence", label: S.inASentence, a: a.read.sentence, b: b.read.sentence },
    { key: "works", label: S.works, a: a.read.works, b: b.read.works },
    { key: "flat", label: S.flat, a: a.read.flat, b: b.read.flat },
  ].filter((r) => r.a !== null || r.b !== null);
  const interestLines = [
    shared.both.length > 0 ? { key: "both", head: S.both, items: shared.both } : null,
    shared.onlyA.length > 0 ? { key: "a", head: onlyOf(a.name), items: shared.onlyA } : null,
    shared.onlyB.length > 0 ? { key: "b", head: onlyOf(b.name), items: shared.onlyB } : null,
  ].filter((l): l is { key: string; head: string; items: string[] } => l !== null);
  if (rows.length === 0 && interestLines.length === 0) return null;
  return (
    <Card className="mt-5 px-4 py-1 max-md:px-5">
      <div className="@container divide-y divide-border">
        {rows.map((r) => (
          <div key={r.key} data-read-row={r.key} className="py-3 @min-[640px]:grid @min-[640px]:grid-cols-[132px_minmax(0,1fr)_minmax(0,1fr)] @min-[640px]:gap-4">
            <h2 className="text-meta font-[600] text-foreground-secondary max-md:text-ui max-md:font-normal!">{r.label}</h2>
            <Cell side={a} text={r.a} />
            <Cell side={b} text={r.b} />
          </div>
        ))}
        {interestLines.length > 0 && (
          <div data-read-row="interests" className="py-3 @min-[640px]:grid @min-[640px]:grid-cols-[132px_minmax(0,1fr)] @min-[640px]:gap-4">
            <h2 className="text-meta font-[600] text-foreground-secondary max-md:text-ui max-md:font-normal!">{S.interests}</h2>
            <div className="mt-2 flex flex-col gap-1 @min-[640px]:mt-0">
              {interestLines.map((l) => {
                // The head in bold, its colon with it: the line's words are the words file's.
                const line = interestLine(l.head, l.items);
                const cut = l.head.length + 1;
                return (
                  <p key={l.key} className="break-words text-ui text-foreground">
                    <span className="font-[600]">{line.slice(0, cut)}</span>
                    {line.slice(cut)}
                  </p>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
