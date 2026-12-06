import p from "../price.module.css";

/**
 * The price's check (prototype d10/bottom `.ck`): beside a card's included line it is decoration; in the compare table
 * it is the value, so there it carries `label` ("Included") as an image.
 */
export function Check({ label }: { label?: string }) {
  return (
    <svg
      className={p.ck}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}
