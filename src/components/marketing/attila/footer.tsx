import Link from "next/link";

import { MavenLogo } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { WORDS } from "./words";

/** The foot, on the close's ink: the lockup, links to pages the app has (none yet), the company. */
export function Footer() {
  const links = WORDS.footer.links;
  return (
    <footer className={cn(styles.foot, styles.ink)} data-ink="">
      <div className={styles.ft}>
        <Link href="/" aria-label={WORDS.header.home} className={styles.logo}>
          <MavenLogo size={14} />
        </Link>
        {links.length > 0 && (
          <ul className={styles.ftLinks}>
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.label}</Link>
              </li>
            ))}
          </ul>
        )}
        <small>{WORDS.footer.company}</small>
      </div>
    </footer>
  );
}
