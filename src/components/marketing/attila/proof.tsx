import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import {
  CROWD, drawn, FOUNDER, isSlot, PROOF, PROOF_PREVIEW, RATING, RECEIPTS,
  type CrowdEntry, type FounderEntry, type ProofEntry, type RatingEntry, type ReceiptEntry, type Slot,
} from "./proof-data";
import { WORDS } from "./words";

/** The mark on an open slot, so nobody mistakes it for a result. */
const Tag = () => <span className={styles.slotTag}>{WORDS.proof.slot.tag}</span>;

/** One creator: the change in big figures, their sentence, who they are and the way to check it. */
function Result({ e }: { e: ProofEntry | Slot }) {
  const s = WORDS.proof.slot;
  const open = isSlot(e);
  const v = open ? { ...s, photo: "", url: undefined } : e;
  return (
    <figure className={cn(open && styles.slot)}>
      {open && <Tag />}
      <p className={styles.proofR}>
        <b>
          {v.before} → {v.after}
        </b>
        <span>
          {v.measure}
          {v.span ? `, ${v.span}` : ""}
        </span>
      </p>
      <blockquote>{v.quote}</blockquote>
      <figcaption>
        {open ? (
          <i className={styles.slotFace} aria-hidden="true" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a 44 px face from the creator; no image pipeline for these yet
          <img src={v.photo} alt="" width={44} height={44} loading="lazy" />
        )}
        <span>
          <b>{v.name}</b>
          <span>
            {v.handle}
            {v.followers ? ` · ${v.followers}` : ""} · {v.platform}
          </span>
        </span>
        {v.url && (
          <a href={v.url} target="_blank" rel="noopener noreferrer nofollow">
            {WORDS.proof.see}
          </a>
        )}
      </figcaption>
    </figure>
  );
}

/**
 * Proof: creators' results, real ones only. With no real entry the section is not on the page at all; in a preview
 * build the open slots are drawn too, each marked as one (proof-data.ts). `entries` and `preview` are for tests.
 */
export function Proof({ entries = PROOF, preview = PROOF_PREVIEW }: { entries?: readonly (ProofEntry | Slot)[]; preview?: boolean }) {
  const list = drawn(entries, preview);
  if (list.length === 0) return null;
  return (
    <section id="proof" className={cn(styles.proof, styles.ink)} data-ink="" aria-labelledby="attila-proof">
      <div className={styles.proofIn}>
        <p className={styles.label}>{WORDS.proof.label}</p>
        <h2 id="attila-proof" className={styles.h2}>
          {WORDS.proof.title} <span className={styles.dim}>{WORDS.proof.titleEnd}</span>
        </h2>
        <div className={styles.proofQ}>
          {list.map((e, i) => (
            <Result key={isSlot(e) ? `slot-${i}` : e.handle} e={e} />
          ))}
        </div>
      </div>
    </section>
  );
}

/** The founder: a face, a name, a few sentences in the first person and the numbers from their own accounts. */
export function Founder({ entry = FOUNDER, preview = PROOF_PREVIEW }: { entry?: FounderEntry | Slot; preview?: boolean }) {
  const open = isSlot(entry);
  if (open && !preview) return null;
  const v = open ? { ...WORDS.founder.slot, photo: "", url: undefined } : entry;
  return (
    <section id="founder" className={cn(styles.sec, styles.founder, open && styles.slot)} aria-labelledby="attila-founder">
      <p className={styles.label}>{WORDS.founder.label}</p>
      {open && <Tag />}
      <div className={styles.founderIn}>
        {open ? (
          <i className={styles.founderFace} aria-hidden="true" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- the founder's portrait; no image pipeline for it yet
          <img className={styles.founderFace} src={v.photo} alt="" width={96} height={96} loading="lazy" />
        )}
        <div>
          <h2 id="attila-founder">{v.lines[0]}</h2>
          {v.lines.slice(1).map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p className={styles.founderBy}>
            <b>{v.name}</b>
            <span>{v.role}</span>
          </p>
        </div>
      </div>
      <ul className={styles.founderStats}>
        {v.stats.map((st) => (
          <li key={st.label}>
            <b>{st.figure}</b>
            <span>{st.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How many creators use it, with a few of their faces: the line over the rating. */
function Crowd({ entry, preview }: { entry: CrowdEntry | Slot; preview: boolean }) {
  const open = isSlot(entry);
  if (open && !preview) return null;
  const w = WORDS.crowd;
  return (
    <p className={cn(styles.crowd, open && styles.slot)}>
      <span className={styles.crowdFaces} aria-hidden="true">
        {open
          ? [0, 1, 2, 3].map((k) => <i key={k} className={styles.slotFace} />)
          : // eslint-disable-next-line @next/next/no-img-element -- 28 px faces from the creators; no image pipeline for these yet
            entry.faces.slice(0, 5).map((src) => <img key={src} src={src} alt="" width={28} height={28} loading="lazy" />)}
      </span>
      <span>
        {open ? w.slot : w.line(entry.count)} {open && <Tag />}
      </span>
    </p>
  );
}

/**
 * Receipts: creators' own screenshots, each under the result it shows. One column on a phone, so the screenshot can be
 * read; real ones only (in a preview the open slots are drawn, marked).
 */
export function Receipts({ entries = RECEIPTS, preview = PROOF_PREVIEW }: { entries?: readonly (ReceiptEntry | Slot)[]; preview?: boolean }) {
  const list = drawn(entries, preview);
  if (list.length === 0) return null;
  const w = WORDS.receipts;
  return (
    <section id="receipts" className={cn(styles.sec, styles.receipts)} aria-labelledby="attila-receipts">
      <p className={styles.label}>{w.label}</p>
      <h2 id="attila-receipts" className={styles.h2}>
        {w.title} <span className={styles.dim}>{w.titleEnd}</span>
      </h2>
      <ul className={styles.receiptList}>
        {list.map((e, i) => {
          const open = isSlot(e);
          return (
            <li key={open ? `slot-${i}` : e.image} className={cn(open && styles.slot)}>
              <p>
                <b>{open ? w.slot.label : e.label}</b>
                {open ? <Tag /> : e.who && <span>{e.who}</span>}
              </p>
              {open ? (
                <i className={styles.receiptFrame}>{w.slot.alt}</i>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- the creator's own screenshot, shown as it is
                <img src={e.image} alt={e.alt} loading="lazy" />
              )}
              {!open && e.url && (
                <a href={e.url} target="_blank" rel="noopener noreferrer nofollow">
                  {w.see}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Under the hero's action: how many creators use it (with a few faces), then the rating: five stars, the score, how
 * many reviews and where they can be read. Each line only once it is real.
 */
export function Rating({
  entry = RATING, crowd = CROWD, preview = PROOF_PREVIEW,
}: { entry?: RatingEntry | Slot; crowd?: CrowdEntry | Slot; preview?: boolean }) {
  return (
    <>
      <Crowd entry={crowd} preview={preview} />
      <Stars entry={entry} preview={preview} />
    </>
  );
}

function Stars({ entry, preview }: { entry: RatingEntry | Slot; preview: boolean }) {
  const open = isSlot(entry);
  if (open && !preview) return null;
  const w = WORDS.rating;
  const text = open ? w.slot : w.line(entry.score, entry.count, entry.source);
  const stars = (
    <svg viewBox="0 0 84 16" role="img" aria-label={w.stars}>
      {[0, 1, 2, 3, 4].map((k) => (
        <path key={k} transform={`translate(${k * 17} 0)`} d="M8 1.2l2.1 4.3 4.7.7-3.4 3.3.8 4.7L8 12l-4.2 2.2.8-4.7L1.2 6.2l4.7-.7z" />
      ))}
    </svg>
  );
  return (
    <p className={cn(styles.rating, open && styles.slot)}>
      {stars}
      {open ? (
        <span>
          {text} <Tag />
        </span>
      ) : (
        <a href={entry.url} target="_blank" rel="noopener noreferrer nofollow">
          {text}
        </a>
      )}
    </p>
  );
}
