"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { rowOf, titleOf } from "@/components/library-next/chat-row-data";
import { GlassButton } from "@/components/shell/glass";
import { ComposeIcon } from "@/components/shell/icons";
import { MenuButton } from "@/components/shell/menu-button";
import { useSideNavCollapse } from "@/components/shell/use-side-nav-collapse";
import { useThreadActions } from "@/components/shell/use-thread-actions";
import { shownThreadTitle } from "@/components/shell/use-thread-title";
import { useThreadList, type ThreadSummary } from "@/hooks/queries";
import { useAccountStats, useRefreshStaleStats } from "@/hooks/queries/use-account-stats";
import { libraryKeys, useLibraryRecent } from "@/hooks/queries/use-library";
import { useProfile } from "@/hooks/queries/use-profile";
import { greetingNameOf } from "@/lib/funnel-v3/first-run-state";
import type { LibraryChat, LibraryPage } from "@/lib/library/library-page";
import { whenLabel } from "@/lib/time-ago";

import { ConfirmEmailLine } from "./first-run/confirm-email";
import { FirstRunCard } from "./first-run/first-run-card";
import { FirstRunFace, FirstRunStatus } from "./first-run/first-run-head";
import { useFirstRun } from "./first-run/first-run-provider";
import { firstNameOf, greetingFor, initialsOf } from "./greeting";
import { HomeScreen, type HomeFace, type HomeRecentRow, type HomeSkillId } from "./home-screen";
import { platformIdOf } from "@/components/brand/platform-logo";

/**
 * Home with its data (spec 2026-11-23 §3): the greeting's name from the profile, the last chats,
 * and whether the sidebar shows them beside the page. The phone's top row carries the drawer's
 * opener, which draws the face the shell publishes and reads nothing here. The composer draws it and
 * hands in the field, the balance and the skill state.
 *
 * Recent is the first page of Library's summary (`useLibraryRecent`: one
 * request under its own key, so a refetch never re-asks the pages the Library has loaded): its three
 * chats last written to, each as Library draws it. While that request is out, when it failed, or while it is behind the sidebar's list (a chat
 * written to, renamed or deleted since), Recent is the sidebar list's titles and times, as before:
 * Home is the first screen of a session and never shows a gap or an error for it. A summary found
 * behind is asked for again, once for each state of the list. Nothing here is paid; a tap is a
 * navigation.
 *
 * No "Money made" line any more (owner 2026-12-10: "remove the earned line"), so Home does not read Earn.
 */

export const HOME_RECENT_LIMIT = 3;

/** Home's Recent (spec §3.1): the chats last written to, newest first, titled ones only (an untitled
 *  chat is empty). Not the sidebar's order: that one puts pinned chats first, and under the word
 *  "Recent", with no pin on the rows, a pinned chat from the summer above today's reads as a fault. */
export function recentRows(threads: ThreadSummary[] | undefined): HomeRecentRow[] {
  return (threads ?? [])
    .map((thread) => ({ thread, title: thread.title?.trim() ?? "", at: new Date(thread.updated_at).getTime() || 0 }))
    .filter(({ title }) => title !== "")
    .sort((a, b) => b.at - a.at)
    .slice(0, HOME_RECENT_LIMIT)
    .map(({ thread, title }) => ({ id: thread.id, title: shownThreadTitle(title), when: whenLabel(thread.updated_at) }));
}

/** Recent from Library's summary: the chats `recentChats` picked, each as
 *  Library draws it (tile, title, line, gauge), through Library's own mapping. A posted chat's line
 *  is Library's too, its mark included (after posting); the gauge stays what Attila said. */
export function summaryRows(chats: readonly LibraryChat[]): HomeRecentRow[] {
  return chats.map((chat) => {
    const row = rowOf(chat);
    return {
      id: row.id,
      title: row.title,
      when: null,
      summary: { tile: { lead: row.lead, frame: row.frame, still: row.still }, line: row.line, gauge: row.gauge, posted: row.posted ?? null },
    };
  });
}

/** A stored time to compare; null when it does not read as one. */
function timeOf(at: string): number | null {
  const t = Date.parse(at);
  return Number.isFinite(t) ? t : null;
}

/** The chats Recent shows from the summary's first page: the three last written to, newest first.
 *  Not its first three: the page leads with the pinned chats, and an old one is not "recent". The
 *  page holds every chat among the thirty last written to, so these are the creator's latest three.
 *  Equal times keep the page's order (its own by last message). Never an older page: Home asks for
 *  one page only. */
export function recentChats(page: LibraryPage | undefined): LibraryChat[] {
  const chats = page?.chats;
  if (!Array.isArray(chats)) return [];
  const at = (chat: LibraryChat) => timeOf(chat.updatedAt) ?? Number.NEGATIVE_INFINITY;
  return [...chats].sort((a, b) => (at(a) === at(b) ? 0 : at(b) > at(a) ? 1 : -1)).slice(0, HOME_RECENT_LIMIT);
}

const titleText = (title: string | null | undefined): string | null => title?.trim() || null;

/**
 * Whether the summary's rows (`shown`) still say what the sidebar's list says. The list is read
 * again after every send, new chat, rename, pin and delete; the summary is not. So each shown chat
 * must be in the list with the same last-message time (and the same title, when both have one), and
 * no titled chat of the list written to after the oldest shown one may be missing. With no list (it
 * is loading, or failed) there is nothing to hold it to.
 */
export function summaryAgrees(shown: readonly LibraryChat[], threads: readonly ThreadSummary[] | undefined): boolean {
  if (!threads) return true;
  const listed = new Map(threads.map((thread) => [thread.id, thread]));
  for (const chat of shown) {
    const thread = listed.get(chat.id);
    if (!thread || timeOf(thread.updated_at) !== timeOf(chat.updatedAt)) return false;
    const [ours, theirs] = [titleText(chat.title), titleText(thread.title)];
    if (ours !== null && theirs !== null && ours !== theirs) return false;
  }
  const ids = new Set(shown.map((chat) => chat.id));
  const oldest = shown.length > 0 ? Math.min(...shown.map((chat) => timeOf(chat.updatedAt) ?? Number.NEGATIVE_INFINITY)) : Number.NEGATIVE_INFINITY;
  return !threads.some(
    (thread) => titleText(thread.title) !== null && !ids.has(thread.id) && (timeOf(thread.updated_at) ?? Number.NEGATIVE_INFINITY) > oldest,
  );
}

export interface HomeNextProps {
  field: React.ReactNode;
  /** The remix carousel, drawn by the composer (it owns the drops' warm and the Remix handoff). */
  remixes?: React.ReactNode;
  /** The armed skill (its chip pressed, its starters shown), or null for plain chat. */
  activeSkill: HomeSkillId | null;
  /** The "/" list is open over the field: the chips and starters step aside. */
  slashOpen?: boolean;
  onPickSkill(id: HomeSkillId): void;
  /** The armed skill's chip tapped again: back to plain chat. */
  onClearSkill(): void;
  /** A starter's text into the field. */
  onFill(text: string): void;
  /** The upload starter: the video picker, inside the tap. */
  onUpload(): void;
  /** The editor is open to this account: Home shows the Edit chip (plan 2026-11-24-editor-screens-a). */
  editOpen?: boolean;
  /** "chat": the empty chat "New chat" opens; "home" (default): Home. */
  mode?: "home" | "chat";
}

/** The creator's face on Home from the profile: their picture, initials, and the connected account. */
export interface ProfileFace {
  name?: string;
  avatar?: string | null;
  account?: { platform: string; handle: string; displayName: string | null; avatar: string | null } | null;
}

export function faceOf(profile: ProfileFace | undefined): HomeFace | null {
  if (!profile) return null;
  const account = profile.account ?? null;
  const picture = profile.avatar ?? account?.avatar ?? null;
  const handle = account?.handle ?? null;
  if (!picture && !handle) return null;
  return {
    picture,
    initials: initialsOf(profile.name || account?.displayName || handle || ""),
    platform: platformIdOf(account?.platform),
    handle,
  };
}

export function HomeNext({
  field,
  remixes,
  activeSkill,
  slashOpen = false,
  onPickSkill,
  onClearSkill,
  onFill,
  onUpload,
  editOpen = false,
  mode = "home",
}: HomeNextProps): React.JSX.Element {
  // Until the profile has answered, the heading holds: "Good morning." growing a name a moment
  // later reads as a flicker on the first screen.
  // Only while the first attempt is out: the query stays pending through its retries, and a
  // failing request must not leave the heading blank (and busy) for as long as they take.
  const { data: profile, isPending, failureCount } = useProfile();
  const profilePending = isPending && failureCount === 0;
  const { data: threads } = useThreadList();
  const summary = useLibraryRecent();
  const actions = useThreadActions();
  const queryClient = useQueryClient();
  const { collapsed } = useSideNavCollapse();
  // Home never renders on the server (the shell's auth guard), so the clock is safe at first render.
  const [now] = useState(() => new Date());
  // Funnel v3's first run (spec 2026-12-10 part 2), on Home only (never on the empty New chat). Without the provider,
  // or with v3 off, nothing is read and Home is as before.
  const firstRun = useFirstRun();
  const fr = mode === "home" ? firstRun.read : null;
  const name = (fr && greetingNameOf(fr)) ?? firstNameOf(profile?.name);
  const face = faceOf(profile);
  // The account's figures under the greeting (plan 2026-12-11-home-stats-line), on Home only (not New chat, not the
  // first run, which has its status line there). While an account's figures are on their way (first attempt only, as
  // the heading), the line holds its place; none (no account, no snapshot, a failed read): no line, Home as before.
  // Stale figures show while the account is read again in the background, once a day.
  const statsShown = mode === "home" && !fr;
  const statsQuery = useAccountStats({ enabled: statsShown });
  const account = profile?.account ?? null;
  const fetched = statsShown ? (statsQuery.data ?? null) : null;
  // Right after an audience pick the profile and the figures are read again separately: until both name the same
  // account, the old account's figures never stand beside the new picture (the row holds its place).
  const theirs = !!fetched && !!account && (fetched.handle !== account.handle || fetched.platform !== account.platform);
  const stats = theirs ? null : fetched;
  const statsPending = statsShown && !!account && ((statsQuery.isPending && statsQuery.failureCount === 0) || theirs);
  useRefreshStaleStats(stats);

  // The summary's rows when they are in and agree with the sidebar's list; else the list's own.
  const page = summary.data;
  const shown = recentChats(page);
  const behind = page !== undefined && !summaryAgrees(shown, threads);
  const fromSummary = page !== undefined && !behind;
  const recent = fromSummary ? summaryRows(shown) : recentRows(threads);

  /**
   * A Recent row opens its chat with no way back to Library (`threadBack`), and, for a chat with no
   * title of its own, the name its row shows, so its header names it the same. The summary is
   * marked old, not read now: what the creator does in the chat shows when Home or Library is next
   * on screen.
   */
  const openRecent = (id: string) => {
    const chat = fromSummary ? shown.find((one) => one.id === id) : undefined;
    actions.openThread(id, chat && !chat.title?.trim() ? { title: titleOf(chat) } : undefined);
    void queryClient.invalidateQueries({ queryKey: libraryKeys.all, refetchType: "none" });
  };

  // Behind the list: ask for the summary again, once for each state of the list (a list that comes
  // back the same is the same state), and not while a request for it is already out.
  const { refetch, isFetching } = summary;
  const askedFor = useRef<ThreadSummary[] | undefined>(undefined);
  useEffect(() => {
    if (!behind || isFetching || askedFor.current === threads) return;
    askedFor.current = threads;
    void refetch();
  }, [behind, isFetching, threads, refetch]);

  return (
    <HomeScreen
      greeting={profilePending && !fr ? null : greetingFor(now, name)}
      remixes={remixes}
      // The phone's top bar, the Claude app's (owner 2026-12-10): the menu at the left; New chat at the right on
      // Home (on New chat itself there is nothing to start).
      opener={<MenuButton variant="lines" />}
      trailing={
        mode === "chat" ? undefined : (
          <GlassButton aria-label="New chat" onClick={actions.newThread}>
            <ComposeIcon aria-hidden />
          </GlassButton>
        )
      }
      field={field}
      activeSkill={activeSkill}
      slashOpen={slashOpen}
      onPickSkill={onPickSkill}
      onClearSkill={onClearSkill}
      onFill={onFill}
      onUpload={onUpload}
      recent={recent}
      onOpenThread={openRecent}
      // The sidebar's own Recent is on screen only while it is open.
      recentOnDesktop={collapsed}
      editOpen={editOpen}
      mode={mode}
      face={face}
      stats={stats}
      statsPending={statsPending}
      firstRun={fr ? { face: <FirstRunFace fallback={face} />, status: <FirstRunStatus />, card: <FirstRunCard /> } : null}
      // The confirm line reads this tab's storage on its first render: it is only ever drawn after the first read,
      // which the browser asks for once the page runs (never on the server, never while hydrating).
      aboveField={mode === "home" && firstRun.confirm && firstRun.userId ? <ConfirmEmailLine email={firstRun.confirm.email} userId={firstRun.userId} /> : null}
    />
  );
}
