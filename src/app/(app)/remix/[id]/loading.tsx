import { RemixLoading } from "@/components/remix-page/remix-page";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { REMIX_PAGE_ENABLED } from "@/lib/flags/remix-page";

/** /remix/[id] while its page resolves: the remix page's own loading frame, so the route shows one loading look. */
export default function RemixRouteLoading() {
  if (!NEW_LOOK_ENABLED || !REMIX_PAGE_ENABLED) return null;
  return <RemixLoading />;
}
