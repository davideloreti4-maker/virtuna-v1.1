import { EarnLoading } from "@/components/earn-next/earn-screen";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

/** /earn while its page resolves: the screen's own placeholders, so the route shows one loading look. */
export default function EarnRouteLoading() {
  if (!NEW_LOOK_ENABLED) return null;
  return <EarnLoading />;
}
