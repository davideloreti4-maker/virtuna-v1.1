-- Spec 2026-12-07 handle-first, §4: the free-build gate's read and getLatestPost's read, as an ANONYMOUS user sees
-- them under RLS, on the real schema. Everything is rolled back. Run only on the owner's word (SQL editor).
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'other@example.com', false, now(), now());

-- One built audience each (the gate counts: not General, not a preset, with a signature).
insert into public.audiences (user_id, name, type, platform, mode, is_general, is_preset, signature)
values
  ('00000000-0000-4000-8000-0000000000d1', '@nia.tests', 'personal', 'tiktok', 'socials', false, false, '{}'::jsonb),
  ('00000000-0000-4000-8000-0000000000e1', '@other', 'personal', 'tiktok', 'socials', false, false, '{}'::jsonb);

-- The anonymous user's two TikTok accounts: the one the build synced last, and an older one whose newer post is not
-- the latest's.
insert into public.connected_accounts (id, user_id, platform, handle, last_synced_at)
values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.tests', now()),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.old', now() - interval '30 days');
-- The synced account's posts: the oldest, the newest unpinned, a newer pinned one, one with no post time; and the
-- older account's post, newer than all of them.
insert into public.account_posts (account_id, user_id, platform, handle, post_id, posted_at, is_pinned)
values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.tests', 'oldest', now() - interval '3 days', false),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.tests', 'newest', now() - interval '2 days', false),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.tests', 'pinned', now() - interval '1 day', true),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.tests', 'undated', null, false),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.old', 'other-account', now() - interval '1 hour', false);

-- From here on, the anonymous user's own session (RLS applies).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated","is_anonymous":true}', true);

do $$
begin
  -- free-build.ts: the subscription read sees no plan, and the count sees the anonymous user's one audience only.
  assert (select count(*) from public.user_subscriptions where user_id = '00000000-0000-4000-8000-0000000000d1') = 0,
    'no plan row for the anonymous user';
  assert (select count(*) from public.audiences
           where user_id = '00000000-0000-4000-8000-0000000000d1' and is_general = false and is_preset = false and signature is not null) = 1,
    'the gate counts the anonymous user''s one built audience';
  assert (select count(*) from public.audiences where user_id = '00000000-0000-4000-8000-0000000000e1') = 0,
    'RLS hides another user''s audience';
  -- getLatestPost (src/lib/account-metrics/latest-post.ts), its two reads as written: the platform's account synced
  -- last (then the newest made), and that account's newest unpinned post with a post time.
  assert (select p.post_id
            from public.account_posts p
           where p.account_id = (select a.id
                                   from public.connected_accounts a
                                  where a.user_id = '00000000-0000-4000-8000-0000000000d1' and a.platform = 'tiktok'
                                  order by a.last_synced_at desc nulls last, a.created_at desc
                                  limit 1)
             and p.user_id = '00000000-0000-4000-8000-0000000000d1'
             and p.is_pinned = false
             and p.posted_at is not null
           order by p.posted_at desc
           limit 1) = 'newest',
    'the latest post is the newest unpinned one of the account synced last';
end $$;

reset role;
rollback;
