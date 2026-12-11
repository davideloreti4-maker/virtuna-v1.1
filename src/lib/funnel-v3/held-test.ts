/**
 * held-test.ts — a Test held for the buyer's audience (spec part 2, "The first Test"; "An upload here is held until
 * the audience is ready and the first Test has been sent, then sent (held in this browser; a reload keeps it)").
 *
 * The held Test is a `FirstTestInput` (`runFirstTest` sends it when its time comes), kept in local storage: a link,
 * or a video already uploaded to storage (a File cannot survive a reload). One per browser; a newer one replaces it.
 * The switch (`setFirstRunHold`) is the first-run provider's: on, the composer holds a Test from the field here
 * instead of sending it to General.
 *
 * A hold answers false when nothing was kept (the upload did not go, the link is not one /api/analyze takes, this
 * browser keeps nothing): the composer then leaves the Test in the field rather than clearing it for nothing.
 *
 * The entry keeps the user it was held for (`setHeldUser`, the session's, which the first-run provider sets from its
 * read): one browser can hold two accounts in turn (a shared laptop, a sign-out and in), and one account's held Test
 * must never run on another's audience. Another user's entry (or one naming none) is no held Test once the user is
 * known, and is cleared; before the user is known, an entry is read only if it names no user either.
 */
import { nanoid } from "nanoid";

import type { FirstTestInput } from "@/lib/funnel-next/first-test";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { parseVideoLink } from "@/lib/platform/video-link";
import { createClient } from "@/lib/supabase/client";

export type HeldTest = FirstTestInput;

const KEY = "attila.firstRun.held";
/** Under the orphan sweep's 24 h, so a held upload is never swept before it is sent. */
export const HELD_TTL_MS = 20 * 60 * 60_000;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let holdOn = false;
/** Whose held Test this browser reads and writes now; null while not known. */
let heldUser: string | null = null;

/** A link /api/analyze takes (`parseVideoLink`, the rule the composer and the route share), or a stored upload. */
function valid(t: unknown): t is HeldTest {
  if (!t || typeof t !== "object") return false;
  const x = t as Record<string, unknown>;
  if (x.kind === "link") return typeof x.url === "string" && parseVideoLink(x.url) !== null;
  return x.kind === "upload" && typeof x.storagePath === "string" && x.storagePath !== "" && (x.platform === "tiktok" || x.platform === "instagram");
}

export function readHeld(store: Storage | null = browserStorage("local"), now: number = Date.now()): HeldTest | null {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? "null") as { test?: unknown; at?: unknown; userId?: unknown } | null;
    if (!raw) return null;
    const owner = typeof raw.userId === "string" ? raw.userId : null;
    if (owner !== heldUser) {
      // Not this user's: never theirs to run. Cleared once we know who reads (quietly: it reads as nothing either way).
      if (heldUser !== null) store?.removeItem(KEY);
      return null;
    }
    if (typeof raw.at !== "number" || now - raw.at > HELD_TTL_MS || !valid(raw.test)) return null;
    return raw.test;
  } catch {
    return null;
  }
}

/** Held for the user known now (`setHeldUser`). */
export function writeHeld(test: HeldTest, store: Storage | null = browserStorage("local"), now: number = Date.now()): void {
  store?.setItem(KEY, JSON.stringify({ test, at: now, userId: heldUser }));
  emit();
}

export function clearHeld(store: Storage | null = browserStorage("local")): void {
  store?.removeItem(KEY);
  emit();
}

export function subscribeHeld(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setFirstRunHold(on: boolean): void {
  if (holdOn === on) return;
  holdOn = on;
  emit();
}

export function firstRunHoldOn(): boolean {
  return holdOn;
}

/** The session's user (the first-run provider's, from its read), or null while not known; a change is heard. */
export function setHeldUser(userId: string | null): void {
  if (heldUser === userId) return;
  heldUser = userId;
  emit();
}

/**
 * The composer's upload, by its rules (`composer.tsx`'s Test path and `runBroughtVideo`: bucket `videos`, the user's
 * folder, `<userId>/<nanoid>.<ext>`); the storage path, or null when it did not go (no session, a refusal, a throw).
 */
export async function uploadTestVideo(file: File): Promise<string | null> {
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id;
    if (!userId) return null;
    const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase();
    const path = `${userId}/${nanoid()}.${ext}`;
    const { error } = await supabase.storage.from("videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
    return error ? null : path;
  } catch {
    return null;
  }
}

/** Kept in this browser and readable back; false when the storage is out of reach or refuses the write. */
function keep(test: HeldTest): boolean {
  const store = browserStorage("local");
  if (!store || !valid(test)) return false;
  try {
    writeHeld(test, store);
  } catch {
    return false;
  }
  return true;
}

export function holdLinkForFirstRun(url: string): boolean {
  return keep({ kind: "link", url });
}

export async function holdUploadForFirstRun(file: File, platform: string): Promise<boolean> {
  const path = await uploadTestVideo(file);
  if (!path) return false;
  return keep({ kind: "upload", storagePath: path, platform: platform === "instagram" ? "instagram" : "tiktok" });
}
