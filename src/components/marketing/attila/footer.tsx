import Link from "next/link";

import { MavenLogo } from "@/components/brand/maven-logo";
import { LOGIN_URL } from "@/lib/routes";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { WORDS } from "./words";

/**
 * The foot, on the close's ink: the lockup with what Attila is under it, and the header's links (the page's three anchors, then Sign in, then the
 * legal pages once the app has them: none yet), a hairline, the © line.
 */
export function Footer() {
  return (
    <footer className={cn(styles.foot, styles.ink)} data-ink="">
      <div className={styles.ft}>
        <div>
          <Link href="/" aria-label={WORDS.header.home} className={styles.logo}>
            <MavenLogo size={14} />
          </Link>
          <p className={styles.ftLine}>{WORDS.brand.line}</p>
        </div>
        <nav aria-label={WORDS.footer.navLabel} className={styles.ftNav}>
          {WORDS.footer.nav.map((a) => (
            <a key={a.href} href={a.href}>
              {a.label}
            </a>
          ))}
          <Link href={LOGIN_URL}>{WORDS.header.signIn}</Link>
          {WORDS.footer.links.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
        </nav>
        <small>{WORDS.footer.copyright}</small>
      </div>
    </footer>
  );
}
