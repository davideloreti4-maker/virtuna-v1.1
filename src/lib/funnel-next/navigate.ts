/** A seam tests replace: the test DOM cannot navigate. */
export function goTo(href: string): void {
  window.location.assign(href);
}

/** The page loaded again, from the server (a seam for the same reason). */
export function reload(): void {
  window.location.reload();
}
