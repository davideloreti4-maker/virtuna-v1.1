import { YouLoading } from "@/components/you-next/you-screen";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

/** /profile while its page resolves: the screen's own placeholders, so the route shows one loading look. */
export default function ProfileLoading() {
  if (!NEW_LOOK_ENABLED) return null;
  return <YouLoading />;
}
