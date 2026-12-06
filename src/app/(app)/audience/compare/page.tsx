/**
 * /audience/compare — two audiences side by side, group by group (spec 2026-12-05-audience-overview, 3.4). A
 * pushed page. The address names the two (`?a=…&b=…`, an audience id or `general`); one that cannot be shown
 * is redirected to the one that is (Next's `redirect()` replaces the address). New look only: with the flag off
 * it goes back to /audience.
 */
import { redirect } from "next/navigation";
import { CompareScreen } from "@/components/audience-next/compare-screen";
import { readCompare } from "@/lib/audience-next/read-audience-roster";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Compare | Attila" };

export default async function AudienceComparePage({ searchParams }: { searchParams: Promise<{ a?: string | string[]; b?: string | string[] }> }) {
  if (!NEW_LOOK_ENABLED) redirect("/audience");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const read = await readCompare(supabase, user.id, await searchParams);
  if (read.kind === "redirect") redirect(read.to); // outside any try: redirect() throws
  return <CompareScreen state={read} />;
}
