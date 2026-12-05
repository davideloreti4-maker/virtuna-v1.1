/**
 * Theme choice for the new look: Light, Dark (default), or Match system.
 *
 * The choice lives in localStorage; <html data-theme> carries what is painted. The server always
 * renders the default (DEFAULT_THEME); THEME_INIT_SCRIPT runs in <head> and corrects it before
 * first paint, so there is no flash. `color-scheme` follows through CSS (globals.css, "NEXT LOOK").
 *
 * No "use client" and no window access at module scope: the root layout imports the script
 * string on the server.
 */

export const THEME_STORAGE_KEY = "maven-theme";
/** Fired on `window` after the choice changes in this tab. */
export const THEME_EVENT = "maven-theme-change";

export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type ResolvedTheme = "light" | "dark";

/**
 * What a visitor gets before choosing (owner ruling 2026-12-05: dark; it was light from
 * 2026-11-18). The server renders it on <html>, and the head script only acts on another choice.
 */
export const DEFAULT_THEME: ResolvedTheme = "dark";

function isThemeChoice(value: unknown): value is ThemeChoice {
  return typeof value === "string" && (THEME_CHOICES as readonly string[]).includes(value);
}

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): ResolvedTheme {
  if (choice === "system") return systemPrefersDark ? "dark" : "light";
  return choice;
}

/**
 * The last choice made on this page. Only read when storage throws: without it, a browser that
 * blocks storage would show the default as chosen while painting another theme, and the next OS
 * scheme change would repaint the chosen theme as the default.
 */
let remembered: ThemeChoice | null = null;

/**
 * The stored choice. Storage first whenever it works, so another tab's change is still followed;
 * when storage is blocked, the choice made on this page, else the default. The default when
 * nothing valid is stored.
 */
export function readThemeChoice(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(stored) ? stored : DEFAULT_THEME;
  } catch {
    return remembered ?? DEFAULT_THEME;
  }
}

function systemPrefersDark(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

/** Paint `choice` on <html> without storing it. */
export function paintTheme(choice: ThemeChoice): ResolvedTheme {
  const resolved = resolveTheme(choice, systemPrefersDark());
  document.documentElement.setAttribute("data-theme", resolved);
  return resolved;
}

/** Store `choice`, paint it, and tell this tab's listeners. */
export function applyThemeChoice(choice: ThemeChoice): ResolvedTheme {
  remembered = choice;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage blocked (private mode): the choice still applies for this page.
  }
  const resolved = paintTheme(choice);
  window.dispatchEvent(new Event(THEME_EVENT));
  return resolved;
}

/** Tests only: forget the in-memory choice, so no test inherits another's. */
export function __resetThemeMemory(): void {
  remembered = null;
}

/**
 * Inline <head> script. Plain ES5, no dependencies, wrapped in try/catch: it must never stop
 * the page. It only acts when the stored choice resolves to light (the server renders dark):
 * "light", or "system" on a system that does not ask for dark. Without matchMedia, "system" is
 * light, as in paintTheme.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_STORAGE_KEY}");var l=c==="light"||(c==="system"&&!(typeof window.matchMedia==="function"&&window.matchMedia("(prefers-color-scheme: dark)").matches));if(l){document.documentElement.setAttribute("data-theme","light")}}catch(e){}})();`;
