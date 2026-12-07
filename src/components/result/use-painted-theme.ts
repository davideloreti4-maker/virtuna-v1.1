"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_THEME, type ResolvedTheme } from "@/lib/theme/theme";

/** The theme painted on <html data-theme> (the new look's light or dark), followed as it changes. */
function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const paintedTheme = (): ResolvedTheme =>
  document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
/* the server renders the default theme on <html> (src/lib/theme/theme.ts) */
const serverTheme = (): ResolvedTheme => DEFAULT_THEME;

export function usePaintedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeTheme, paintedTheme, serverTheme);
}
