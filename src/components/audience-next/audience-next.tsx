"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { MenuButton } from "@/components/shell/menu-button";
import { useThreadActions } from "@/components/shell/use-thread-actions";
import { useToast } from "@/components/ui/toast";
import {
  readOnItsWay,
  useAudienceBuild,
  useAudienceChangedElsewhere,
  useRemoveAudience,
  useRenameAudience,
  useSetDefaultAudience,
} from "@/hooks/queries/use-audience-next";
import { initialOf, type AudiencePage, type AudienceRead } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS, disconnectFailed, newChatsUse, stillReading } from "@/lib/audience-next/audience-words";
import { readAgainRequestOf } from "@/lib/audience-next/build-request";
import { isSessionExpiredRefusal } from "@/lib/auth/session-expired";
import { buildThreadLaunchHref } from "@/lib/room-contract/thread-launch";

import { AudienceMenu } from "./audience-menu";
import { AudienceScreen, type AudienceScreenState } from "./audience-screen";
import { BuildingView } from "./building-view";
import { GroupSheet, useGroupSheet } from "./group-sheet";
import type { AudienceLock } from "./locked-card";
import { ReadAgainSheet } from "./read-again-sheet";

/**
 * Audience with its data (spec 2026-11-25-audience, 3.2 to 3.3 and 3.8): the screen, a
 * group's sheet, More, and what they send. The page is read on the server and handed in (`read`); after a
 * change the router reads it again (`router.refresh()`).
 *
 * - A group: a row or a wedge looks at it (the ring dims the other nine) and opens its sheet; closing
 *   lights the ring again and gives the focus back to the row (`useGroupSheet`).
 * - Try a video on them: a new chat on Home with Test picked (`newThreadAt`: never the last chat,
 *   which the active-chat pointer still names). An audience that is not the one new chats use is
 *   made that first, and Home opens only once the server said yes (the page then counts it as the default,
 *   so a press after a navigation that never landed only opens Home again); a refusal stays here and says so.
 * - Ideas for them (spec 2026-12-06-audience-insight-first, 4.5): the same first step, then a new chat on Home
 *   with Make picked and the field pre-filled from what works with them (`page.ideasPrompt`); never sent on
 *   its own (no `run`). Home does not read `aud`: the default step is what makes that chat use this audience.
 * - Use for new chats: More's item, for an audience new chats do not use yet; the same request. The menu
 *   closes with the focus on More before it sends; the toast names the audience, the page shows it as the
 *   default at once (the item leaves More), and the page is read again.
 * - Rename: the new name shows at once and until the page read again carries it; a refusal puts the old
 *   one back and says so.
 * - Remove (delete, or disconnect with the account): to `/audience` once done; a refusal says so and the
 *   page is read again (an account's audience may be gone even when its account stayed: the audience is
 *   deleted first, as the old screen did, and the account's own disconnect is on You). While it is out,
 *   and once that audience is gone, the two main buttons do nothing for it.
 * - An answer that comes after the creator has left this screen (Try, Ideas, Use for new chats, a
 *   remove) only says so in its toast: nothing navigates, reads again or takes the focus.
 * - Read again (an account's audience: the identity row's Read again when the read is old, or More's item):
 *   asked first (`ReadAgainSheet`); then the same audience is read once more (`useAudienceBuild`, its id in
 *   the request) and the building view stands in for the page, under the title alone (no More: nothing else
 *   should start meanwhile), the page held open by the read itself. A read of this audience still on its way
 *   from a visit the creator left is not started twice: a toast says so; when it ends, the page reads itself
 *   again (`useAudienceChangedElsewhere`). Done: the page is read
 *   again, and the view stays until that read arrives (or `NEXT_READ_MAX_MS`, then it is asked for once
 *   more), so the old groups never show again and Read again cannot start twice. Too little to read keeps
 *   the groups as they were; a failure offers Try again. Either way Close goes back to the page. An expired
 *   session (a 401) is the session dialog's alone: the read goes back to idle and the page shows as it was.
 *   Back on the page, the focus is on the identity row's Read again, or on More when that is not drawn (a
 *   fresh read has none). Which audience new chats use does not change.
 * - An expired session (a 401): the app's session dialog says so, and no refusal toast is added.
 * - A failed read: Try again reads the page again.
 * - Locked (`locked`, the funnel's reveal): the screen draws its lock; no More and no Read again from here.
 */

const S = AUDIENCE_STRINGS;

/** Home with Test picked: no seed, never `run`, no `aud` (the composer does not read it). */
export const TRY_HREF = buildThreadLaunchHref({ input: "", verb: "Test" });
/** Home with Make picked and the field pre-filled; never `run`. */
export const ideasHref = (prompt: string): string => buildThreadLaunchHref({ input: prompt, verb: "Make" });

/** Where a removed audience leaves to: the overview of every audience (or the invitation, with none). */
const AFTER_REMOVE_HREF = "/audience";
/**
 * How long this page waits for its next read after asking for it: after a read again (the building view kept). A navigation and its read land well within this;
 * if none has come by then, the refresh was dropped (a network blip): the page is asked for once more, and
 * the wait ends so the page answers again instead of staying held until the creator leaves.
 */
const NEXT_READ_MAX_MS = 8_000;

/** What the server hands the page (a redirect is the route's, never the screen's). */
export type AudienceNextRead = Exclude<AudienceRead, { kind: "redirect" }>;

type Busy = "try" | "ideas" | "default";

/** The page with a name given here: the pushed title, More; and the source's title and the face's
 *  initial when the name is what the source shows (an audience with no handle). */
export function withName(page: AudiencePage, name: string): AudiencePage {
  const label = page.handle === null ? name : page.label;
  const title = page.kind === "described" ? name : label;
  const face = label === page.label ? page.face : { ...page.face, initial: initialOf(label) };
  // Read again writes its name back into the audience: it carries the name given here, not the old one.
  const readAgain = page.readAgain && { ...page.readAgain, name };
  return { ...page, name, label, face, source: { ...page.source, title }, readAgain };
}

/** Where the focus goes once a read again is over: the identity row's Read again, else More. */
const readAgainButton = () =>
  document.querySelector<HTMLElement>('[data-block="identity"] [data-part="read-again"]') ??
  document.querySelector<HTMLElement>(`[data-block="identity"] button[aria-label^="${S.more}: "]`);

export function AudienceNext({ read, locked = null }: { read: AudienceNextRead; locked?: AudienceLock | null }) {
  const router = useRouter();
  const { toast } = useToast();
  const setDefault = useSetDefaultAudience();
  const rename = useRenameAudience();
  const remove = useRemoveAudience();
  // Try and Ideas open a NEW chat at the launch address: a bare push would land in the last chat, which the
  // active-chat pointer still names.
  const { newThreadAt } = useThreadActions();

  const served = read.kind === "audience" ? read.page : null;
  // A name given here, until the page read again carries it.
  const [named, setNamed] = useState<{ id: string; name: string } | null>(null);
  // An audience made the one new chats use here, until the page is read again (whatever that read says).
  const [madeDefault, setMadeDefault] = useState<string | null>(null);
  const [lastRead, setLastRead] = useState(read);
  const [busy, setBusy] = useState<Busy | null>(null);
  // The request on its way as of the last press, not the last render: two presses can land before one.
  const sending = useRef<Busy | null>(null);
  // The latest read and whether this screen is still on the page, for an answer that comes later.
  const latestRead = useRef(read);
  const mounted = useRef(false);
  // The audience whose remove is out, or done: nothing more is sent for it from here. Another audience
  // shown on this same screen afterwards is free.
  const removing = useRef<string | null>(null);
  // The end of a wait for the next read (`NEXT_READ_MAX_MS`): a read again's view.
  const waitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Read again: the question (open, and the button it gives the focus back to), and the read itself.
  const [question, setQuestion] = useState<{ open: boolean; from: HTMLElement | null }>({ open: false, from: null });
  const { state: reading, slow, start: startRead, reset: resetRead } = useAudienceBuild();
  // Set when the read is over: the next render without it gives the focus to the identity row (`readAgainButton`).
  const backToPage = useRef(false);
  // The read on screen when a read again was done: its view stays until another read replaces this one.
  const doneOn = useRef<AudienceNextRead | null>(null);

  if (named && (!served || served.id !== named.id || served.name === named.name)) setNamed(null);
  if (read !== lastRead) {
    setLastRead(read);
    if (madeDefault) setMadeDefault(null);
  }

  let page = served;
  if (page && named) page = withName(page, named.name);
  if (page && madeDefault) page = { ...page, isDefault: true };

  const groupSheet = useGroupSheet(page?.groups ?? []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    latestRead.current = read;
  }, [read]);
  const dropWaitTimer = useCallback(() => {
    if (waitTimer.current !== null) clearTimeout(waitTimer.current);
    waitTimer.current = null;
  }, []);
  useEffect(() => dropWaitTimer, [dropWaitTimer]);

  /** Back to the page from a read again: its view leaves, and the focus goes to the identity row. */
  const leaveReading = useCallback(() => {
    dropWaitTimer();
    doneOn.current = null;
    backToPage.current = true;
    resetRead();
  }, [dropWaitTimer, resetRead]);

  // Done (the stream closed, or the wait for it ran out): the page is read again. The view stays until that
  // read arrives, so the old groups never show again and Read again cannot start a second read meanwhile;
  // if none has come within `NEXT_READ_MAX_MS`, the page is asked for once more and the view gives way.
  const finished = reading?.phase === "done" ? reading : null;
  useEffect(() => {
    if (!finished) return;
    doneOn.current = latestRead.current;
    router.refresh();
    dropWaitTimer();
    waitTimer.current = setTimeout(() => {
      waitTimer.current = null;
      router.refresh();
      leaveReading();
    }, NEXT_READ_MAX_MS);
  }, [finished, router, dropWaitTimer, leaveReading]);
  // The next read has landed (a refresh, or the server's own): what waited for it lets go, its timer with it.
  // A finished read again leaves for the page that read brought.
  useEffect(() => {
    if (doneOn.current !== null && doneOn.current !== read) leaveReading();
  }, [read, dropWaitTimer, leaveReading]);

  // A read started on a visit the creator left has ended: this page reads itself again.
  useAudienceChangedElsewhere(() => router.refresh());
  // Back on the page (done, or Close): the focus on the button that reads it again, not lost to the body.
  useEffect(() => {
    if (reading !== null || !backToPage.current) return;
    backToPage.current = false;
    readAgainButton()?.focus();
  }, [reading]);

  /** Whether a request from here is on its way. */
  const held = () => sending.current !== null;

  const holdBusy = (name: Busy | null) => {
    sending.current = name;
    setBusy(name);
  };
  /** The audience new chats use becomes this one; false when refused (said here). */
  const makeDefault = async (id: string): Promise<boolean> => {
    try {
      await setDefault.mutateAsync(id);
      return true;
    } catch (error) {
      if (!isSessionExpiredRefusal(error)) toast({ variant: "error", title: S.switchFailed });
      return false;
    }
  };

  /** Try or Ideas: this audience becomes the one new chats use (when it is not), then a new chat opens at `href`. */
  const launch = async (name: "try" | "ideas", href: string) => {
    if (!page || held() || removing.current === page.id) return;
    if (page.isDefault) {
      newThreadAt(href);
      return;
    }
    const { id } = page;
    holdBusy(name);
    const made = await makeDefault(id);
    holdBusy(null);
    if (!made || !mounted.current) return;
    // Now the default: should Home not open (another tap took the navigation), a press opens it again with
    // no second request, and the page answers meanwhile.
    setMadeDefault(id);
    newThreadAt(href);
  };

  const onUseForNewChats = async () => {
    if (!page || held() || removing.current === page.id) return;
    const { id, label } = page;
    holdBusy("default");
    const made = await makeDefault(id);
    holdBusy(null);
    if (!made) return;
    toast({ variant: "default", title: newChatsUse(label) });
    // The creator has left this screen meanwhile: it is said, and nothing else here acts.
    if (!mounted.current) return;
    // The page shows it as the default now (More's item leaves; the focus stayed on More).
    setMadeDefault(id);
    router.refresh();
  };

  const onRename = async (name: string) => {
    if (!page) return;
    const { id } = page;
    setNamed({ id, name });
    try {
      await rename.mutateAsync({ id, name });
      router.refresh();
    } catch (error) {
      // Only this rename's name goes: a newer one may have taken its place.
      setNamed((now) => (now && now.id === id && now.name === name ? null : now));
      if (!isSessionExpiredRefusal(error)) toast({ variant: "error", title: S.renameFailed });
    }
  };

  const onRemove = async () => {
    if (!page || removing.current === page.id) return;
    const { id, removal } = page;
    removing.current = id;
    try {
      await remove.mutateAsync({ id, accountId: removal.kind === "disconnect" ? removal.accountId : null });
      // The creator has left this screen meanwhile: they are not pulled back.
      if (!mounted.current) return;
      router.push(AFTER_REMOVE_HREF);
      router.refresh();
    } catch (error) {
      if (removing.current === id) removing.current = null;
      if (!isSessionExpiredRefusal(error)) {
        toast({ variant: "error", title: removal.kind === "disconnect" ? disconnectFailed(removal.handle) : S.deleteFailed });
      }
      if (mounted.current) router.refresh();
    }
  };

  /** Read again, from the identity row's button or More's item (`from`, where the focus goes back). */
  const onReadAgain = (from: HTMLElement | null) => {
    if (!page?.readAgain || held() || removing.current === page.id) return;
    // Still on its way from a visit the creator left: a second paid read is not started; the toast says so.
    if (readOnItsWay(readAgainRequestOf(page.readAgain))) {
      toast({ variant: "default", title: stillReading(page.readAgain.handle) });
      return;
    }
    setQuestion({ open: true, from });
  };
  const onConfirmReadAgain = () => {
    if (!page?.readAgain) return;
    const started = startRead(readAgainRequestOf(page.readAgain));
    // Started: the question leaves with nowhere to give the focus back to (the building view takes it), and
    // once no read stands in for the page the focus comes back to Read again. Not started (on its way from
    // elsewhere since the question opened): back to where it was opened from, and the toast says so.
    if (started) backToPage.current = true;
    setQuestion((now) => ({ open: false, from: started ? null : now.from }));
    if (!started) toast({ variant: "default", title: stillReading(page.readAgain.handle) });
  };

  const state: AudienceScreenState = page ? { kind: "audience", page } : { kind: read.kind === "failed" ? "failed" : "none" };
  // While a read runs (and while its outcome shows) it stands in for the page, and nothing else starts:
  // the header keeps its title alone.
  const building =
    page && reading ? (
      <BuildingView
        state={reading}
        slow={slow}
        mode="again"
        whose={page.whose}
        initial={page.face.initial}
        onTryAgain={() => startRead(reading.request)}
        onClose={leaveReading}
      />
    ) : undefined;
  // The identity row's More: an audience's, and not while a read stands in for the page.
  const slotted = building ? null : page;

  return (
    <>
      <AudienceScreen
        state={state}
        pushed={read.pushed}
        focus={groupSheet.focus}
        onPickGroup={groupSheet.onPickGroup}
        onTry={() => void launch("try", TRY_HREF)}
        onIdeas={() => {
          if (page?.ideasPrompt) void launch("ideas", ideasHref(page.ideasPrompt));
        }}
        onRetry={() => router.refresh()}
        onReadAgain={!locked && page?.readAgain ? onReadAgain : undefined}
        // More's Use for new chats has no busy state on the page.
        busy={busy === "default" ? null : busy}
        building={building}
        // A place's way into the drawer; a pushed page has the shell's Back there instead.
        opener={read.pushed ? undefined : <MenuButton variant="picture" />}
        locked={locked}
        menu={
          slotted && !locked ? (
            <AudienceMenu
              name={slotted.name}
              removal={slotted.removal}
              onRename={(name) => void onRename(name)}
              onRemove={() => void onRemove()}
              onReadAgain={slotted.readAgain ? onReadAgain : undefined}
              onUseForNewChats={slotted.isDefault ? undefined : () => void onUseForNewChats()}
            />
          ) : undefined
        }
      />
      {page && <GroupSheet {...groupSheet.sheet} whose={page.whose} />}
      {page?.readAgain && (
        <ReadAgainSheet
          open={question.open}
          onOpenChange={(open) => setQuestion((now) => ({ ...now, open }))}
          handle={page.readAgain.handle}
          onConfirm={onConfirmReadAgain}
          returnFocus={question.from}
        />
      )}
    </>
  );
}
