/**
 * route.test.ts — GET /api/remix/page/[id]?v=<n>, the remix page's one read.
 *
 * Mocked at the I/O boundary only: the two Supabase clients are an in-memory fake that applies the
 * query's own filters (eq, jsonb `@>`, order, limit, `.single()`'s PGRST116) and the messages RLS
 * policy (a user client sees only messages in that user's threads), and the three storage signers
 * answer the fixture's URLs. `getBlueprint`, `readBlueprintAnswer`, the card pick and the REAL
 * `buildRemixPageModel` all run on the @tom fixture.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { logger } = vi.hoisted(() => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() },
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/engine/filmstrip/storage", () => ({ signAnalysisFrames: vi.fn(), signScrubFrames: vi.fn() }));
vi.mock("@/lib/remix/clip-storage", () => ({ signClips: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/logger", () => ({ createLogger: vi.fn(() => logger) }));

import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signAnalysisFrames, signScrubFrames } from "@/lib/engine/filmstrip/storage";
import { signClips } from "@/lib/remix/clip-storage";
import { buildRemixPageModel, type RemixPageModel } from "@/lib/remix/page-model";
import { TOM_ANSWER, TOM_BLUEPRINT_ID, tomCard } from "@/lib/remix/__tests__/fixtures/tom";
import { GET } from "../[id]/route";

const mockCreateClient = createClient as unknown as ReturnType<typeof vi.fn>;
const mockCreateService = createServiceClient as unknown as ReturnType<typeof vi.fn>;
const mockCapture = Sentry.captureException as unknown as ReturnType<typeof vi.fn>;
const mockSignFrames = signAnalysisFrames as unknown as ReturnType<typeof vi.fn>;
const mockSignScrub = signScrubFrames as unknown as ReturnType<typeof vi.fn>;
const mockSignClips = signClips as unknown as ReturnType<typeof vi.fn>;

const USER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const THREAD = "00000000-0000-0000-0000-0000000000aa";
const OTHER_THREAD = "00000000-0000-0000-0000-0000000000bb";
const ID = TOM_BLUEPRINT_ID;
/** Made up: the run's real clip keys are `<blueprintId>/<beat>.mp4`, and this repo is public. Opaque to the route. */
const CLIP_PATHS = [0, 1, 2, 3, 4, 5].map((i) => `clip-test/${i}.mp4`);

// ─── An in-memory Supabase at the client boundary ────────────────────────────────────────────

type Row = Record<string, unknown>;
interface Tables { remix_blueprints: Row[]; messages: Row[]; threads: Row[] }
interface Call { client: "user" | "service"; table: string; op: string; args: unknown[] }
type PgError = { code: string; message: string };

const get = (v: unknown, k: string): unknown =>
  v !== null && typeof v === "object" ? (v as Row)[k] : undefined;
/** `body->blocks` → row.body.blocks, as PostgREST reads a json path. */
const at = (row: Row, column: string): unknown => column.split("->").reduce<unknown>((v, k) => get(v, k), row);

/** Postgres jsonb `@>`: every element/key on the right is contained on the left. */
function jsonContains(left: unknown, right: unknown): boolean {
  if (Array.isArray(right)) return Array.isArray(left) && right.every((r) => left.some((l) => jsonContains(l, r)));
  if (right !== null && typeof right === "object") {
    return left !== null && typeof left === "object" && !Array.isArray(left) &&
      Object.entries(right).every(([k, v]) => k in left && jsonContains((left as Row)[k], v));
  }
  return left === right;
}

function query(client: Call["client"], table: string, source: Row[], calls: Call[], fault?: PgError) {
  let rows = [...source];
  let columns: string[] | null = null;
  const log = (op: string, args: unknown[]) => calls.push({ client, table, op, args });
  const project = (r: Row): Row => (columns ? Object.fromEntries(columns.map((c) => [c, r[c]])) : r);
  const b = {
    select(cols: string) {
      log("select", [cols]);
      columns = cols === "*" ? null : cols.split(",").map((c) => c.trim());
      return b;
    },
    eq(col: string, val: unknown) {
      log("eq", [col, val]);
      rows = rows.filter((r) => at(r, col) === val);
      return b;
    },
    contains(col: string, val: unknown) {
      log("contains", [col, val]);
      // postgrest-js turns a JS array into a Postgres ARRAY literal (`cs.{[object Object]}`), which
      // never matches a jsonb array. Only a JSON string reaches PostgREST as jsonb.
      if (typeof val !== "string") throw new Error("contains on jsonb needs a JSON string");
      const want: unknown = JSON.parse(val);
      rows = rows.filter((r) => jsonContains(at(r, col), want));
      return b;
    },
    order(col: string, opts: { ascending: boolean }) {
      log("order", [col, opts]);
      const dir = opts.ascending ? 1 : -1;
      rows.sort((x, y) => (String(at(x, col)) < String(at(y, col)) ? -dir : String(at(x, col)) > String(at(y, col)) ? dir : 0));
      return b;
    },
    limit(n: number) {
      log("limit", [n]);
      rows = rows.slice(0, n);
      return b;
    },
    single() {
      log("single", []);
      if (fault) return Promise.resolve({ data: null, error: fault });
      if (rows.length !== 1) return Promise.resolve({ data: null, error: { code: "PGRST116", message: "0 rows" } });
      return Promise.resolve({ data: project(rows[0]!), error: null });
    },
    then<T>(resolve: (v: { data: Row[] | null; error: PgError | null }) => T, reject?: (e: unknown) => T) {
      const out = fault ? { data: null, error: fault } : { data: rows.map(project), error: null };
      return Promise.resolve(out).then(resolve, reject);
    },
  };
  return b;
}

let tables: Tables;
let calls: Call[];
let faults: Partial<Record<keyof Tables, PgError>>;

function connect(viewer: string | null) {
  // The service client bypasses RLS; the user's client sees messages only in threads it owns
  // (`messages_select_own`, migration 20260711193000).
  mockCreateService.mockImplementation(() => ({
    from: (t: keyof Tables) => query("service", t, tables[t], calls, faults[t]),
  }));
  mockCreateClient.mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: viewer ? { id: viewer } : null }, error: null }) },
    from: (t: keyof Tables) => {
      const own = new Set(tables.threads.filter((th) => th.user_id === viewer).map((th) => th.id));
      const visible = t === "messages" ? tables.messages.filter((m) => own.has(m.thread_id)) : tables[t];
      return query("user", t, visible, calls, faults[t]);
    },
  });
}

// ─── The @tom run, stored as prod stores it ──────────────────────────────────────────────────

/** A run's card for one version, carrying the fields Part 2 adds (which a strict parse would strip). */
function card(variant: 0 | 1 | 2, extra: Row = {}) {
  const props = tomCard(variant);
  return {
    type: "remix-card",
    props: {
      ...props,
      madeFor: props.whoItsFor,
      verdict: { provenance: "projected", mode: "hook", yours: 70 + variant, original: 60 },
      proof: { ...props.proof, likes: 1000 + variant },
      ...extra,
    },
  };
}

function message(id: string, threadId: string, createdAt: string, blocks: unknown[]): Row {
  return { id, thread_id: threadId, role: "assistant", created_at: createdAt, body: { kcGenVersion: "gen.1.2.0", blocks } };
}

function blueprintRow(over: Row = {}): Row {
  return {
    id: ID,
    user_id: USER,
    thread_id: THREAD,
    source_video_id: TOM_ANSWER.sourceUrl,
    blueprint: TOM_ANSWER.blueprint,
    script: TOM_ANSWER.script,
    clip_uris: CLIP_PATHS,
    created_at: "2026-11-25T10:00:00Z",
    ...over,
  };
}

const RUN_MESSAGE = message("m-run", THREAD, "2026-11-25T10:00:05Z", [
  { type: "markdown", props: { text: "Three ways to remix it." } },
  card(0),
  card(1),
  card(2),
]);

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  faults = {};
  tables = {
    remix_blueprints: [blueprintRow()],
    threads: [{ id: THREAD, user_id: USER }, { id: OTHER_THREAD, user_id: OTHER }],
    messages: [RUN_MESSAGE],
  };
  connect(USER);
  mockSignFrames.mockResolvedValue(TOM_ANSWER.frames);
  mockSignScrub.mockResolvedValue(TOM_ANSWER.scrubFrames);
  mockSignClips.mockResolvedValue(TOM_ANSWER.clips);
});

const call = (id: string = ID, search = "") =>
  GET(new Request(`http://localhost/api/remix/page/${id}${search}`), { params: Promise.resolve({ id }) });

const modelOf = async (res: Response) => ((await res.json()) as { model: RemixPageModel }).model;
const messageCalls = () => calls.filter((c) => c.table === "messages");

// ─── Tests ───────────────────────────────────────────────────────────────────────────────────

describe("GET /api/remix/page/[id]", () => {
  it("401s before touching the database when signed out", async () => {
    connect(null);
    const res = await call();
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("400s on an id that is not the nanoid shape", async () => {
    const res = await call("../../etc/passwd");
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it.each(["-1", "1.5", "one", "", "1e2"])("400s on ?v=%j, which is not a non-negative integer", async (v) => {
    const res = await call(ID, `?v=${v}`);
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("404s when the blueprint is someone else's, and never looks for a card", async () => {
    tables.remix_blueprints = [blueprintRow({ user_id: OTHER })];
    const res = await call();
    expect(res.status).toBe(404);
    expect(messageCalls()).toEqual([]);
    expect(mockCapture).not.toHaveBeenCalled();
  });

  it("404s when no message in the run's thread carries a card for this blueprint", async () => {
    tables.messages = [
      message("m-other", THREAD, "2026-11-25T10:00:05Z", [card(0, { blueprintId: "zzzzzzzzzzzz" })]),
    ];
    const res = await call();
    expect(res.status).toBe(404);
    expect(mockCapture).not.toHaveBeenCalled();
  });

  it("404s, with a warning, when the chosen card fails the block schema", async () => {
    tables.messages = [message("m-bad", THREAD, "2026-11-25T10:00:05Z", [card(0, { adaptedHook: "" })])];
    const res = await call();
    expect(res.status).toBe(404);
    expect(logger.warn).toHaveBeenCalled();
  });

  it("500s and reports when the blueprint read THROWS (an unapplied table), never 404", async () => {
    faults.remix_blueprints = { code: "PGRST205", message: "Could not find the table 'public.remix_blueprints'" };
    const res = await call();
    expect(res.status).toBe(500);
    expect(mockCapture).toHaveBeenCalledTimes(1);
  });

  it("500s and reports when the messages read fails", async () => {
    faults.messages = { code: "57014", message: "canceling statement due to statement timeout" };
    const res = await call();
    expect(res.status).toBe(500);
    expect(mockCapture).toHaveBeenCalledTimes(1);
  });

  it("serves ?v=1 from version 1's OWN card, future fields intact", async () => {
    const res = await call(ID, "?v=1");
    expect(res.status).toBe(200);
    const model = await modelOf(res);

    expect(model.version).toBe(1);
    expect(model.versionCount).toBe(3);
    // `madeFor` and `verdict` come from the card, and only from the card of the version shown:
    // version 0's card would give both as null here.
    expect(model.madeFor).toBe(tomCard(1).whoItsFor);
    expect(model.verdict).toEqual({ provenance: "projected", mode: "hook", yours: 71, original: 60 });
    // A nested field the block schema does not know yet survives the read.
    expect(model.source.likes).toBe(1001);
    expect(model.beats.at(-1)?.yours).toContain("Le Creuset");
    // Exactly the model Task 4 builds from this card and the row's signed answer.
    expect(model).toEqual(
      JSON.parse(JSON.stringify(buildRemixPageModel({ blueprintId: ID, card: card(1).props as never, answer: TOM_ANSWER, version: 1 }))),
    );
  });

  it("serves the first card's own version when no ?v is asked", async () => {
    const model = await modelOf(await call());
    expect(model.version).toBe(0);
    expect(model.madeFor).toBe(tomCard(0).whoItsFor);
    expect(model.beats.at(-1)?.yours).toContain("Meal Plan");
  });

  it("with no ?v, the version is the FIRST matching card's, not 0", async () => {
    tables.messages = [message("m-run", THREAD, "2026-11-25T10:00:05Z", [card(2), card(0)])];
    const model = await modelOf(await call());
    expect(model.version).toBe(2);
    expect(model.madeFor).toBe(tomCard(2).whoItsFor);
  });

  it("an old one-card run (no blueprintVariant) serves that card for any ?v, at the asked version", async () => {
    const { blueprintVariant: _drop, ...props } = card(0).props;
    tables.messages = [message("m-old", THREAD, "2026-11-25T10:00:05Z", [{ type: "remix-card", props }])];

    const model = await modelOf(await call(ID, "?v=2"));
    expect(model.version).toBe(2);
    expect(model.beats.at(-1)?.yours).toContain("Whisk");
    // The card is version 0's, so its own-version fields do not leak onto version 2.
    expect(model.madeFor).toBeNull();
    expect(model.verdict).toBeNull();
  });

  it("looks the card up in the row's thread with the user's client: jsonb containment, newest first, one row", async () => {
    await call();
    const user = messageCalls();
    expect(user.every((c) => c.client === "user")).toBe(true);
    expect(user.map((c) => [c.op, ...c.args])).toEqual(
      expect.arrayContaining([
        ["select", "body"],
        ["eq", "thread_id", THREAD],
        ["contains", "body->blocks", JSON.stringify([{ type: "remix-card", props: { blueprintId: ID } }])],
        ["order", "created_at", { ascending: false }],
        ["limit", 1],
      ]),
    );
    // The blueprint row itself is read by the service client, scoped by user_id.
    expect(calls.filter((c) => c.table === "remix_blueprints" && c.op === "eq").map((c) => c.args)).toEqual([
      ["id", ID],
      ["user_id", USER],
    ]);
  });

  it("the newest message carrying the card wins", async () => {
    tables.messages = [
      message("m-old", THREAD, "2026-11-25T10:00:05Z", [card(0, { madeFor: "the first run" })]),
      message("m-new", THREAD, "2026-11-26T09:00:00Z", [card(0, { madeFor: "the revised run" })]),
    ];
    const model = await modelOf(await call());
    expect(model.madeFor).toBe("the revised run");
  });

  it("a row with no thread_id falls back to the user's own messages (RLS), with no thread filter", async () => {
    tables.remix_blueprints = [blueprintRow({ thread_id: null })];
    tables.messages = [
      RUN_MESSAGE,
      // Newer, same blueprint id, someone else's thread: RLS keeps it out of the user's read.
      message("m-foreign", OTHER_THREAD, "2026-12-01T00:00:00Z", [card(0, { madeFor: "not yours" })]),
    ];

    const res = await call();
    expect(res.status).toBe(200);
    expect((await modelOf(res)).madeFor).toBe(tomCard(0).whoItsFor);
    expect(messageCalls().some((c) => c.op === "eq")).toBe(false);
    expect(messageCalls().every((c) => c.client === "user")).toBe(true);
  });

  it("answers { model } only: no user id, thread id or storage path crosses the wire", async () => {
    const res = await call(ID, "?v=1");
    const text = await res.text();
    expect(Object.keys(JSON.parse(text) as object)).toEqual(["model"]);
    for (const secret of [USER, THREAD, "user_id", "thread_id", "clip_uris", ...CLIP_PATHS]) {
      expect(text).not.toContain(secret);
    }
    // The clips it does carry are the signed URLs, from the row's paths.
    expect(mockSignClips).toHaveBeenCalledWith(CLIP_PATHS);
  });

  it("a storage fault costs the media, not the page", async () => {
    mockSignClips.mockRejectedValue(new Error("storage down"));
    const res = await call();
    expect(res.status).toBe(200);
    const model = await modelOf(res);
    expect(model.media.clips).toEqual([]);
    expect(model.beats).not.toHaveLength(0);
    expect(mockCapture).not.toHaveBeenCalled();
  });
});
