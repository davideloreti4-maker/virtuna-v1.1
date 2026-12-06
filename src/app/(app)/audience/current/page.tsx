/**
 * /audience/current — no page: a redirect to the page of the audience new chats use (spec
 * 2026-12-05-audience-overview, 3.1), chosen as `/audience` chose before it became the overview; with none, to
 * `/audience`. `?guide=1` is kept, so /start's guided arrival starts the guide where it lands. Both looks.
 */
import { redirect } from "next/navigation";
import { readCurrentHref } from "@/lib/audience-next/read-audience-roster";
import { createClient } from "@/lib/supabase/server";

export default async function CurrentAudiencePage({ searchParams }: { searchParams: Promise<{ guide?: string | string[] }> }) {
  const { guide } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const to = user ? await readCurrentHref(supabase, user.id) : "/audience";
  redirect(guide === "1" ? `${to}?guide=1` : to);
}
