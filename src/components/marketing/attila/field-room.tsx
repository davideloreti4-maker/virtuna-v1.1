import { FUNNEL_COOKIE, FUNNEL_V3_COOKIE } from "@/lib/funnel-next/switch";

/** On `<html>` while the funnel's cookie says on (hero.module.css keeps the field's room by it). */
export const FIELD_ROOM_ATTR = "data-funnel";

/**
 * The page is prerendered, so its server cannot know the funnel's switch: it draws today's button, and the funnel's
 * taller field (handle-field.tsx) takes its place once the page runs. Before the first paint this marks `<html>` when
 * the `funnel_v2` cookie says on (the proxy sets it on this very response, so a first visit has it too), and the hero
 * keeps the field's room from the start: nothing under it moves when the field comes (Dec 8: the strip under it moved
 * 92 px, a layout shift of 0.0545 on a slow phone). The same test as `cookieSaysOn` (switch.ts), as a string the browser
 * runs while it reads the page: `funnel_v2=1` and not `funnel_v3=1` (v2 yields to v3, so no room for a field that never
 * comes). `<html>` takes the attribute without a hydration warning (layout.tsx).
 */
export const FIELD_ROOM_SCRIPT = `/(?:^|;\\s*)${FUNNEL_COOKIE}=1(?:;|$)/.test(document.cookie)&&!/(?:^|;\\s*)${FUNNEL_V3_COOKIE}=1(?:;|$)/.test(document.cookie)&&document.documentElement.setAttribute("${FIELD_ROOM_ATTR}","")`;

/** First in the landing, before the hero: run while the page is read, before anything under it is drawn. */
export function FieldRoom() {
  return <script dangerouslySetInnerHTML={{ __html: FIELD_ROOM_SCRIPT }} />;
}
