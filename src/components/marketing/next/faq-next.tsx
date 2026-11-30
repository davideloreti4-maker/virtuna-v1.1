"use client";

import { ChevronDown } from "lucide-react";

import { FAQ_ITEMS } from "@/components/marketing/faq/faq-accordion";

/**
 * The FAQ in the new look: the legacy page's questions (`FAQ_ITEMS`, one list for both looks), as
 * native disclosures in one card with hairlines between them. A client leaf only because the list
 * lives in a client module: a server component would receive its reference, not its items.
 */
export function FaqNext() {
  return (
    <div className="divide-y divide-border rounded-3xl bg-surface px-5 shadow-[var(--shadow-rest)] md:px-7">
      {FAQ_ITEMS.map((item) => (
        <details key={item.id} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-5 text-left text-title font-[560] text-foreground [&::-webkit-details-marker]:hidden">
            {item.q}
            <ChevronDown
              aria-hidden="true"
              className="size-5 shrink-0 text-foreground-secondary transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <p className="-mt-1 max-w-[68ch] pb-5 text-ui text-foreground-secondary">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
