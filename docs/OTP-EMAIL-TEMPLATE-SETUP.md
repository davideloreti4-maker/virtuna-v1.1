# Auth emails: templates and sender (Supabase)

**Project:** `virtuna-v1.1` · ref `qyxvxleheckijapurisj` · eu-west-1

## State (2026-12-11, verified live)

- **Sender:** custom SMTP through Resend (`smtp.resend.com`, 465, user `resend`, password = a Resend key), from
  `Attila <hello@attilalabs.com>`. The domain is verified in Resend; mail is DKIM-signed for attilalabs.com, and
  `_dmarc` is `p=none`. Without custom SMTP, Supabase's built-in sender only reaches the org's team members.
- **Templates (dashboard → Authentication → Emails → Templates).** All three carry the code, and the subject
  `{{ .Token }} is your Attila code`, so a phone's notification shows the code:

| Template | Sent when | File mirrored here |
|---|---|---|
| Confirm signup | `signInWithOtp` to a NEW address (cold funnel traffic) | `supabase/templates/otp-confirmation.html` |
| Magic Link | `signInWithOtp` to a known address (returning sign-in) | `supabase/templates/otp-magic-link.html` |
| Change Email Address | funnel v3's anonymous buyer adds an email (`updateUser({ email })`) | `supabase/templates/otp-email-change.html` |

- **Change Email Address also carries a link** to `/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/home`.
  It signs the buyer in on another device; the ready mail tells them to use it.
- **Rate limits:** email 2,000/h. "Minimum interval per user" should be 45 s, the app's resend cooldown
  (`RESEND_COOLDOWN_SECONDS`).

**The dashboard is the source.** The files and `supabase/config.toml` mirror it by hand, for review and history.

## Changing a template

Edit it in the dashboard, then copy the same text into the file here in the same PR.

**Never run `supabase config push` against production.** It pushes every `[auth]` setting in `config.toml`, and that
file holds no SMTP settings. Production would lose its mail sender, and every code email would stop.

## Verify (as done 2026-12-11)

Use throwaway inboxes, then delete the test users.

1. `/login` with a NEW address: the code email arrives with the code in its subject, and typing the code signs in.
2. `/login` with a known address: the same, through the Magic Link template.
3. A funnel visitor adds an email: the code email arrives. Its code confirms the account (it is no longer anonymous),
   and its link, opened in a clean browser, signs in.
4. If a send fails, the page says "Something went wrong". Read Supabase's auth logs: `535 Authentication credentials
   invalid` means the SMTP username or key is wrong.
