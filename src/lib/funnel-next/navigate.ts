/** A seam tests replace: the test DOM cannot navigate. */
export function goTo(href: string): void {
  window.location.assign(href);
}
