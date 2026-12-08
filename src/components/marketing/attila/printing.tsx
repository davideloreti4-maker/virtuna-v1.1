"use client";

import { useRef, useState, type KeyboardEvent } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { handleOf } from "./ledger-data";
import { FORMATS } from "./printing-data";
import { short } from "./scale";
import x from "./sections.module.css";
import { WORDS } from "./words";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** The eye before a count of views. */
const EYE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="2" />
    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);

/**
 * Creators are printing views (owner 2026-12-08, in place of "Their videos": VolumeReel's "Apps are printing views
 * with reactions", from our own numbers). The headline, then the library's four largest formats as tabs, each with its
 * views summed (printing-data.ts, counted), and under the one picked, its total and three of its posts: each its cover,
 * its views and its creator's @, opening the post. Real data, drawn everywhere. The tabs are a tab list (arrow keys
 * move between them); Tutorials is open first, and the server draws every panel, the others hidden.
 */
export function Printing() {
  const w = WORDS.printing;
  const [on, setOn] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const d = STEP[e.key];
    if (!d) return;
    e.preventDefault();
    const next = (i + d + FORMATS.length) % FORMATS.length;
    setOn(next);
    tabs.current[next]?.focus();
  };

  return (
    <section id="printing" className={cn(x.psec, x.prsec)} aria-labelledby="attila-printing">
      <div className={x.pIn}>
        <h2 id="attila-printing" className={styles.h2}>
          {w.title} <span className={styles.dim}>{w.titleEnd}</span>
        </h2>
        <div className={x.prTabs} role="tablist" aria-label={w.tabs}>
          {FORMATS.map((f, i) => (
            <button
              key={f.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`attila-fmt-${f.id}`}
              aria-selected={i === on}
              aria-controls={`attila-fmt-${f.id}-posts`}
              tabIndex={i === on ? 0 : -1}
              className={x.prTab}
              onClick={() => setOn(i)}
              onKeyDown={onKey(i)}
            >
              <b>{f.name}</b> <span>{w.views(short(f.views))}</span>
            </button>
          ))}
        </div>
        {FORMATS.map((f, i) => (
          <div
            key={f.id}
            id={`attila-fmt-${f.id}-posts`}
            role="tabpanel"
            aria-labelledby={`attila-fmt-${f.id}`}
            hidden={i !== on}
            className={x.prPanel}
            data-format={f.id}
          >
            <p className={x.prTotal}>
              <b>{w.views(short(f.views))}</b> {w.on(f.posts)}
            </p>
            <ul className={x.prPosts}>
              {f.top.map((p) => {
                const handle = handleOf(p);
                const views = short(p.views);
                return (
                  <li key={p.url}>
                    <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={WORDS.formats.see(handle, views)}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a post's cover from our bucket, 9:16, lazy */}
                      <img src={p.img} alt="" width={112} height={199} loading="lazy" decoding="async" fetchPriority="low" />
                      <span className={x.fmtW} aria-hidden="true">
                        <b>
                          {EYE}
                          {views}
                        </b>
                        <small>{handle}</small>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
