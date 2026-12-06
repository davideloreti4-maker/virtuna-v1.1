import { ResultPage } from "@/components/result/result-page";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

/** /simulation/[id] while its page resolves: the result page's own loading frame, so the route shows one loading look. */
export default function SimulationLoading() {
  if (!NEW_LOOK_ENABLED) return null;
  return <ResultPage state={{ kind: "loading" }} />;
}
