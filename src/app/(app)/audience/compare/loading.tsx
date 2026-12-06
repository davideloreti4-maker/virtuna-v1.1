import { CompareScreen } from "@/components/audience-next/compare-screen";

/** /audience/compare's outline (its own: without it, /audience's overview outline would show). */
export default function AudienceCompareLoading() {
  return <CompareScreen state={{ kind: "loading" }} />;
}
