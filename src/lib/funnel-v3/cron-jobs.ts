import type { SupabaseClient } from "@supabase/supabase-js";

import { abandonedMailJob } from "./abandoned-mail";
import { trialReminderJob } from "./trial-reminder";

export interface CronJob {
  name: string;
  /** Does what is due at `now`; answers how many it did. */
  run(db: SupabaseClient, now: Date): Promise<number>;
}

/** Run in order every 15 minutes by /api/cron/funnel-mail. Part 2 appends its jobs. The reminder goes first: it is
 *  time-critical (the day before a charge), the abandoned mail is not. */
export const FUNNEL_CRON_JOBS: CronJob[] = [trialReminderJob, abandonedMailJob];
