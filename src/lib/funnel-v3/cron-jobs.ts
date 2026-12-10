import type { SupabaseClient } from "@supabase/supabase-js";

import { abandonedMailJob } from "./abandoned-mail";
import { buildRecoveryJob } from "./build-recovery";
import { readyMailJob } from "./ready-mail";
import { trialReminderJob } from "./trial-reminder";

export interface CronJob {
  name: string;
  /** Does what is due at `now`; answers how many it did. */
  run(db: SupabaseClient, now: Date): Promise<number>;
}

/** Run in order every 15 minutes by /api/cron/funnel-mail. The reminder goes first: it is time-critical (the day
 *  before a charge), the abandoned mail is not. Part 2 appends its build recovery (before the ready mails, so a build
 *  finished by a restarted run is mailed next time) and the ready mails it missed. */
export const FUNNEL_CRON_JOBS: CronJob[] = [trialReminderJob, abandonedMailJob, buildRecoveryJob, readyMailJob];
