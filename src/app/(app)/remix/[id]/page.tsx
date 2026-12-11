import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RemixPage } from "@/components/remix-page/remix-page";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { REMIX_PAGE_ENABLED } from "@/lib/flags/remix-page";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const metadata: Metadata = { title: "Remix | Attila" };

/** The `?v=` the route sends on: a plain number only (`GET /api/remix/page/[id]` answers 400 to anything else). */
const VERSION_RE = /^\d{1,4}$/u;

/**
 * `/remix/[blueprintId]?v=<n>`: one remix's own page (remix page spec §1). The new look's and the remix page's
 * switches both on, else this address does not exist. Signed in through the (app) layout; the read itself is the
 * owner's only (`GET /api/remix/page/[id]`).
 */
export default async function RemixRoute({ params, searchParams }: PageProps) {
  if (!NEW_LOOK_ENABLED || !REMIX_PAGE_ENABLED) notFound();
  const { id } = await params;
  const raw = (await searchParams).v;
  const v = Array.isArray(raw) ? raw[0] : raw;
  const initialVersion = v !== undefined && VERSION_RE.test(v) ? Number(v) : null;
  return <RemixPage key={id} blueprintId={id} initialVersion={initialVersion} />;
}
