import { Button } from "@/components/ui/button";
import { payFirstAction } from "@/lib/funnel-next/actions";

import { focusOnMount } from "./card-title";

/** Over the per-IP daily cap, or a second build after a successful one (spec §1 "Pay-first"). The creator path
 *  names the creator's audience. The words can run to two or three lines on a phone: the button grows with them. */
export function PayFirstCard({ isOwn, handle, onPay }: { isOwn: boolean; handle: string; onPay(): void }) {
  return (
    <div className="flex flex-col gap-4">
      <Button ref={focusOnMount} variant="primary" size="xl" className="h-auto py-3 text-center" onClick={onPay}>
        {payFirstAction(isOwn, handle)}
      </Button>
    </div>
  );
}
