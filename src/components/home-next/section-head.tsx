import * as React from "react";
import Link from "next/link";

import { ChevronIcon } from "@/components/thread-next/field-icons";

/**
 * A Home section's head: its title at the left, a way to see the rest at the right ("Library ›",
 * "Discover ›"), and anything else the section puts there (the carousel's steps). One shape for every
 * section, so the page reads as one list of parts. 36 tall on a phone (a thumb's row), 28 from md up.
 */
export function SectionHead({
  id,
  title,
  link,
  children,
}: {
  id: string;
  title: string;
  link?: { href: string; label: string };
  children?: React.ReactNode;
}) {
  return (
    <div className="flex h-9 items-center justify-between gap-2 px-1 md:h-7">
      {/* The global h2 tracking is unlayered and beats a utility: set inline. */}
      <h2 id={id} className="truncate text-ui font-[640] text-foreground" style={{ letterSpacing: "normal" }}>
        {title}
      </h2>
      {(link || children) && (
        <div className="flex shrink-0 items-center gap-2">
          {children}
          {link && (
            <Link
              href={link.href}
              className="tap-44 inline-flex items-center gap-0.5 text-meta font-[560] text-foreground-secondary transition-colors duration-150 hover:text-foreground"
            >
              {link.label}
              <ChevronIcon size={14} aria-hidden className="text-foreground-muted" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
