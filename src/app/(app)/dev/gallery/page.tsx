import { notFound } from "next/navigation";

import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

import { isTabId } from "./catalog";
import { DevGallery } from "./dev-gallery";

/**
 * /dev/gallery — the new look's gallery, as /dev/cards is the old look's: every skill's answer card, every
 * wait and loading state, the sheets, the field, the result pages and the UI kit, each the real component
 * on fixtures, on one page with tabs. Funnel: the sign-up flow's cards. Pages: every state of every per-screen dev page, in a frame.
 * Nothing here sends anything. Dev-only: the /dev layout opens it in production too (signed in; owner 2026-12-07), and with the flag off it
 * does not exist (the old look keeps /dev/cards).
 *
 *   /dev/gallery?tab=overview|skills|loading|sheets|field|results|funnel|kit|pages
 *
 * What it shows is `catalog.ts`; its drift guard fails when a /dev/answers state or a screen's state is
 * not in it.
 */

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || undefined;

export default async function DevGalleryPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!NEW_LOOK_ENABLED) notFound();
  const tab = one((await searchParams).tab) ?? "overview";
  if (!isTabId(tab)) notFound();
  return <DevGallery initialTab={tab} />;
}
