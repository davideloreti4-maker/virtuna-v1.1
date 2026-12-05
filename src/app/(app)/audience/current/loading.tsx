import { AudienceNextLoading } from "@/components/audience-next/audience-screen";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import AudienceLoading from "../loading";

/** /audience/current's outline, new look (its own: without it, /audience's overview outline would show for the
 *  redirect). Flag off: the parent's, exactly as before. */
export default function AudienceCurrentLoading() {
  if (NEW_LOOK_ENABLED) return <AudienceNextLoading pushed />;
  return <AudienceLoading />;
}
