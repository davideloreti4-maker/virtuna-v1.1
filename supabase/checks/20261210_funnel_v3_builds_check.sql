-- Proves 20261210160000_funnel_v3_builds.sql on the real schema. Everything is rolled back.
-- Run on the owner's word in the Supabase SQL editor, after 20261210150000_funnel_v3_leads.sql.
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000b101', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-00000000b102', 'authenticated', 'authenticated', 'other@example.com', false, now(), now());

insert into public.funnel_leads (user_id, goal, platform, handle, email, paid_at)
values ('00000000-0000-4000-8000-00000000b101', 'grow', 'tiktok', 'sierra', 'buyer@example.com', now());

-- 1. One active build per user; the inputs match the kind.
insert into public.audience_builds (id, user_id, kind, platform, handle, goal)
values ('00000000-0000-4000-8000-00000000c101', '00000000-0000-4000-8000-00000000b101', 'account', 'tiktok', 'sierra', 'grow');

do $$
begin
  begin
    insert into public.audience_builds (user_id, kind, platform, handle, goal)
    values ('00000000-0000-4000-8000-00000000b101', 'account', 'tiktok', 'sierra', 'grow');
    assert false, 'a second active build for the same user must be refused';
  exception when unique_violation then null;
  end;
  begin
    insert into public.audience_builds (user_id, kind, platform, handle, description, goal)
    values ('00000000-0000-4000-8000-00000000b102', 'account', 'tiktok', 'x', 'both', 'grow');
    assert false, 'an account build carries no description';
  exception when check_violation then null;
  end;
end $$;

-- 2. The claim: the first caller takes the row, the second takes nothing.
do $$
declare n int;
begin
  select count(*) into n from public.claim_audience_build('00000000-0000-4000-8000-00000000c101');
  assert n = 1, 'the first claim takes the queued row';
  select count(*) into n from public.claim_audience_build('00000000-0000-4000-8000-00000000c101');
  assert n = 0, 'a second claim finds it running and takes nothing';
  assert (select attempts from public.audience_builds where id = '00000000-0000-4000-8000-00000000c101') = 1, 'one attempt';
  assert (select status from public.audience_builds where id = '00000000-0000-4000-8000-00000000c101') = 'running', 'running';
end $$;

-- 3. Recovery: silent for 6 minutes, back to the queue once; silent again, failed.
update public.audience_builds set heartbeat_at = now() - interval '7 minutes'
 where id = '00000000-0000-4000-8000-00000000c101';
do $$
declare r public.audience_builds;
begin
  select * into r from public.recover_stale_audience_builds(now() - interval '6 minutes');
  assert r.status = 'queued' and r.error = 'stalled' and r.heartbeat_at > now() - interval '1 minute', 'first stall: queued again';
  perform public.claim_audience_build(r.id);
  update public.audience_builds set heartbeat_at = now() - interval '7 minutes' where id = r.id;
  select * into r from public.recover_stale_audience_builds(now() - interval '6 minutes');
  assert r.status = 'failed' and r.attempts = 2 and r.finished_at is not null, 'second stall: failed';
end $$;

-- 3b. Recovery of a build that already saved its audience (stopped in its best-effort tail or its last write): done,
--     never queued or failed, so never scraped and paid for twice; even on its last attempt, its old error cleared.
--     Without an audience: as above. Fresh with an audience: left running. (These users have no lead: no mail here.)
insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000b107', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-00000000b108', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-00000000b109', 'authenticated', 'authenticated', null, true, now(), now());
insert into public.audiences (id, user_id, name, type, platform, mode, is_general, is_preset, signature)
values
  ('00000000-0000-4000-8000-00000000e107', '00000000-0000-4000-8000-00000000b107', '@fay', 'personal', 'tiktok', 'socials', false, false, '{}'::jsonb),
  ('00000000-0000-4000-8000-00000000e109', '00000000-0000-4000-8000-00000000b109', '@hal', 'personal', 'tiktok', 'socials', false, false, '{}'::jsonb);
insert into public.audience_builds (id, user_id, kind, platform, handle, goal, status, step, attempts, error, audience_id, started_at, heartbeat_at)
values
  ('00000000-0000-4000-8000-00000000c107', '00000000-0000-4000-8000-00000000b107', 'account', 'tiktok', 'fay', 'grow',
   'running', 2, 2, 'ours', '00000000-0000-4000-8000-00000000e107', now() - interval '10 minutes', now() - interval '7 minutes'),
  ('00000000-0000-4000-8000-00000000c108', '00000000-0000-4000-8000-00000000b108', 'account', 'tiktok', 'gus', 'grow',
   'running', 2, 1, null, null, now() - interval '10 minutes', now() - interval '7 minutes'),
  ('00000000-0000-4000-8000-00000000c109', '00000000-0000-4000-8000-00000000b109', 'account', 'tiktok', 'hal', 'grow',
   'running', 2, 1, null, '00000000-0000-4000-8000-00000000e109', now() - interval '2 minutes', now() - interval '1 minute');
do $$
declare n int; r public.audience_builds;
begin
  select count(*) into n from public.recover_stale_audience_builds(now() - interval '6 minutes');
  assert n = 2, 'the two stale rows are recovered, the fresh one is not';
  select * into r from public.audience_builds where id = '00000000-0000-4000-8000-00000000c107';
  assert r.status = 'done' and r.step = 3 and r.error is null and r.attempts = 2 and r.finished_at is not null
     and r.audience_id = '00000000-0000-4000-8000-00000000e107', 'stalled with its audience saved: done, attempts kept';
  select * into r from public.audience_builds where id = '00000000-0000-4000-8000-00000000c108';
  assert r.status = 'queued' and r.error = 'stalled' and r.attempts = 1 and r.step = 2 and r.finished_at is null,
    'stalled without an audience: queued once more, as before';
  select * into r from public.audience_builds where id = '00000000-0000-4000-8000-00000000c109';
  assert r.status = 'running' and r.error is null and r.finished_at is null, 'a fresh heartbeat: left running';
end $$;

-- 4. The ready mail: picked once, only when Home was not seen in the last 2 minutes nor since the build finished
--    (here it finished just now, so the 2 minutes rule), only the named user's.
insert into public.audience_builds (id, user_id, kind, platform, handle, goal, status, step, finished_at)
values ('00000000-0000-4000-8000-00000000c102', '00000000-0000-4000-8000-00000000b101', 'account', 'tiktok', 'sierra', 'grow', 'done', 3, now());
update public.funnel_leads
   set build_id = '00000000-0000-4000-8000-00000000c102', last_seen_at = now() - interval '30 seconds'
 where user_id = '00000000-0000-4000-8000-00000000b101';
do $$
declare n int;
begin
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', null);
  assert n = 0, 'Home seen 30 s ago: no mail (the toast says it)';
  update public.funnel_leads set last_seen_at = now() - interval '3 minutes'
   where user_id = '00000000-0000-4000-8000-00000000b101';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b102');
  assert n = 0, 'another user''s pick takes nothing';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b101');
  assert n = 1, 'not seen for 3 minutes: one mail';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', null);
  assert n = 0, 'never twice';
end $$;

-- 4b. Watched it finish: Home seen after the build finished means the toast said it, so a later cron never mails.
insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values ('00000000-0000-4000-8000-00000000b103', 'authenticated', 'authenticated', null, true, now(), now());
insert into public.audience_builds (id, user_id, kind, platform, handle, goal, status, step, finished_at)
values ('00000000-0000-4000-8000-00000000c103', '00000000-0000-4000-8000-00000000b103', 'account', 'tiktok', 'bo', 'grow',
        'done', 3, now() - interval '10 minutes');
insert into public.funnel_leads (user_id, goal, platform, handle, email, paid_at, build_id, last_seen_at)
values ('00000000-0000-4000-8000-00000000b103', 'grow', 'tiktok', 'bo', 'watcher@example.com', now(),
        '00000000-0000-4000-8000-00000000c103', now() - interval '5 minutes');
do $$
declare n int;
begin
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b103');
  assert n = 0, 'finished 10 min ago, Home seen 5 min ago: watched it finish, no mail';
  update public.funnel_leads set last_seen_at = now() - interval '11 minutes'
   where user_id = '00000000-0000-4000-8000-00000000b103';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b103');
  assert n = 1, 'finished 10 min ago, Home last seen 11 min ago: not seen since it finished, one mail';
end $$;

-- 4c. Bounded as part 1's claims: only builds finished in the last 72 hours, at most p_limit leads a pick, oldest
--     finished first. Every lead above is stamped by now, so the cron's picks below see only these three.
insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000b104', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-00000000b105', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-00000000b106', 'authenticated', 'authenticated', null, true, now(), now());
insert into public.audience_builds (id, user_id, kind, platform, handle, goal, status, step, finished_at)
values
  ('00000000-0000-4000-8000-00000000c104', '00000000-0000-4000-8000-00000000b104', 'account', 'tiktok', 'cy', 'grow',
   'done', 3, now() - interval '20 minutes'),
  ('00000000-0000-4000-8000-00000000c105', '00000000-0000-4000-8000-00000000b105', 'account', 'tiktok', 'di', 'grow',
   'done', 3, now() - interval '30 minutes'),
  ('00000000-0000-4000-8000-00000000c106', '00000000-0000-4000-8000-00000000b106', 'account', 'tiktok', 'ed', 'grow',
   'done', 3, now() - interval '73 hours');
insert into public.funnel_leads (user_id, goal, platform, handle, email, paid_at, build_id)
values
  ('00000000-0000-4000-8000-00000000b104', 'grow', 'tiktok', 'cy', 'cy@example.com', now(), '00000000-0000-4000-8000-00000000c104'),
  ('00000000-0000-4000-8000-00000000b105', 'grow', 'tiktok', 'di', 'di@example.com', now(), '00000000-0000-4000-8000-00000000c105'),
  ('00000000-0000-4000-8000-00000000b106', 'grow', 'tiktok', 'ed', 'ed@example.com', now(), '00000000-0000-4000-8000-00000000c106');
do $$
declare n int; picked text;
begin
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b106');
  assert n = 0, 'finished 73 hours ago: outside the window, no mail';
  update public.audience_builds set finished_at = now() - interval '71 hours' where id = '00000000-0000-4000-8000-00000000c106';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b106');
  assert n = 1, 'the same lead, finished 71 hours ago: inside the window, one mail';

  select count(*), max(user_id::text) into n, picked from public.pick_ready_mails(now() - interval '2 minutes', null, 1);
  assert n = 1 and picked = '00000000-0000-4000-8000-00000000b105', 'two due, p_limit 1: one picked, the older build''s';
  assert (select ready_mail_at from public.funnel_leads where user_id = '00000000-0000-4000-8000-00000000b104') is null,
    'the other stays unstamped for the next pick';
  select count(*), max(user_id::text) into n, picked from public.pick_ready_mails(now() - interval '2 minutes', null, 1);
  assert n = 1 and picked = '00000000-0000-4000-8000-00000000b104', 'the next pick takes the other';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', null, 1);
  assert n = 0, 'then none';
end $$;

-- 5. What the runner writes with the service role (here: the editor's role, which bypasses RLS as the service role
--    does) lands on the buyer and on no one else, as each user's own session reads it.
insert into public.connected_accounts (id, user_id, platform, handle)
values ('00000000-0000-4000-8000-00000000d101', '00000000-0000-4000-8000-00000000b101', 'tiktok', 'sierra');
insert into public.audiences (id, user_id, name, type, platform, mode, is_general, is_preset, source_account_id, signature)
values ('00000000-0000-4000-8000-00000000e101', '00000000-0000-4000-8000-00000000b101', '@sierra', 'personal', 'tiktok',
        'socials', false, false, '00000000-0000-4000-8000-00000000d101', '{}'::jsonb);
insert into public.account_posts (account_id, user_id, platform, handle, post_id, posted_at, is_pinned, views)
values ('00000000-0000-4000-8000-00000000d101', '00000000-0000-4000-8000-00000000b101', 'tiktok', 'sierra', '7391',
        now() - interval '1 day', false, 604);
update public.audience_builds set audience_id = '00000000-0000-4000-8000-00000000e101'
 where id = '00000000-0000-4000-8000-00000000c102';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000b101","role":"authenticated","is_anonymous":true}', true);
do $$
begin
  assert (select count(*) from public.audience_builds) = 2, 'the buyer reads their two builds';
  assert (select count(*) from public.audiences where id = '00000000-0000-4000-8000-00000000e101') = 1, 'the audience is theirs';
  assert (select count(*) from public.connected_accounts where id = '00000000-0000-4000-8000-00000000d101') = 1, 'the account is theirs';
  assert (select views from public.account_posts where post_id = '7391') = 604, 'the post is theirs';
  assert (select build_id from public.funnel_leads) = '00000000-0000-4000-8000-00000000c102', 'their lead points at the done build';
  begin
    update public.audience_builds set status = 'done';
    assert false, 'a user never writes a build';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000b102","role":"authenticated"}', true);
do $$
begin
  assert (select count(*) from public.audience_builds) = 0, 'another user sees no build';
  assert (select count(*) from public.audiences where id = '00000000-0000-4000-8000-00000000e101') = 0, 'nor the audience';
  assert (select count(*) from public.account_posts where post_id = '7391') = 0, 'nor the post';
  begin
    perform public.claim_audience_build('00000000-0000-4000-8000-00000000c101');
    assert false, 'a user never claims a build';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
