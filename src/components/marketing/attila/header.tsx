import Link from "next/link";

import { MavenLogo } from "@/components/brand/maven-logo";
import { LOGIN_URL } from "@/lib/routes";

import styles from "./landing.module.css";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/** The bar: sticky on the paper with a hairline under it; the lockup, the page's three anchors (wide only), Sign in, the action. */
export function Header() {
  return (
    <header className={styles.top}>
      <div className={styles.topIn}>
        <Link href="/" aria-label={WORDS.header.home} className={styles.logo}>
          <MavenLogo size={16} />
        </Link>
        <nav aria-label={WORDS.header.navLabel} className={styles.nav}>
          {WORDS.header.nav.map((a) => (
            <a key={a.href} href={a.href}>
              {a.label}
            </a>
          ))}
        </nav>
        <div className={styles.topR}>
          <Link href={LOGIN_URL} className={styles.login}>
            {WORDS.header.signIn}
          </Link>
          <StartLink variant="header" />
        </div>
      </div>
    </header>
  );
}
