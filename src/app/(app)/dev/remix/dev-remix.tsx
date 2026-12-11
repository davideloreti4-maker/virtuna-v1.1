"use client";

import { useRouter } from "next/navigation";
import { RemixPageView } from "@/components/remix-page/remix-page";
import type { RemixPageModel } from "@/lib/remix/page-model";

/** Script it and the verdict's link, shown so their look can be judged; they go nowhere on this page. */
const nothing = () => {};

/**
 * /dev/remix's client side: the page's body on the fixed model. The version switch replaces `?ver=` (keeping `t` and
 * `verdict`), and the server page draws that version.
 */
export function DevRemix({
  model,
  startAt,
  query,
}: {
  model: RemixPageModel;
  startAt: number | null;
  query: { t: string | null; verdict: boolean };
}) {
  const router = useRouter();
  const onVersion = (version: number) => {
    const params = new URLSearchParams({ ver: String(version) });
    if (query.t !== null) params.set("t", query.t);
    if (query.verdict) params.set("verdict", "1");
    router.replace(`/dev/remix?${params}`, { scroll: false });
  };
  return <RemixPageView model={model} startAt={startAt} onVersion={onVersion} onScript={nothing} onSeeAudience={nothing} />;
}
