import http from "node:http";

/**
 * A stand-in for the placeholder Supabase (`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, baked in at build), for a
 * spec that needs a signed-in page without real credentials. It answers what the session guard asks (the middleware's
 * and the (app) layout's `getUser`, the browser client's) with one made-up ANONYMOUS user, `creator_profiles` with an
 * onboarded row, and "nothing" for every other table. 127.0.0.1 only; started and stopped by the spec. Nothing real is
 * reached, nothing is stored.
 *
 * The browser holds the session the way @supabase/ssr writes it: the cookie `sb-127-auth-token` (127 = the URL's first
 * host label) = `base64-` + base64url(JSON session), on the page's host.
 */
export const SUPABASE_STUB_PORT = 54321;

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const FAR = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;

export const STUB_USER = {
  id: "00000000-0000-4000-8000-0000000000e2",
  aud: "authenticated",
  role: "authenticated",
  email: "",
  is_anonymous: true,
  app_metadata: { provider: "anonymous", providers: ["anonymous"] },
  user_metadata: {},
  identities: [],
  created_at: "2026-12-10T08:00:00Z",
};

const SESSION = {
  access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: STUB_USER.id, aud: "authenticated", role: "authenticated", is_anonymous: true, exp: FAR })}.stand-in`,
  token_type: "bearer",
  expires_in: 3600,
  expires_at: FAR,
  refresh_token: "stand-in",
  user: STUB_USER,
};

/** The cookie a signed-in browser carries for the stub's user, on `domain` (the host the app is opened at). */
export function stubSessionCookie(domain: string) {
  return { name: "sb-127-auth-token", value: `base64-${b64(SESSION)}`, domain, path: "/", httpOnly: false, secure: false, sameSite: "Lax" as const };
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS",
  "access-control-expose-headers": "content-range",
};

export interface SupabaseStub {
  /** Every path the stub was asked for (method and path, no query), in order. */
  asked: string[];
  close(): Promise<void>;
}

export async function startSupabaseStub(): Promise<SupabaseStub> {
  const asked: string[] = [];
  const server = http.createServer((req, res) => {
    const url = req.url ?? "/";
    const send = (code: number, body?: unknown) => {
      res.writeHead(code, { "content-type": "application/json", "content-range": "*/0", ...CORS });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.method === "OPTIONS") return send(204);
    asked.push(`${req.method} ${url.split("?")[0]}`);
    // Drain any body, so a keep-alive socket is reusable.
    req.resume();
    const single = /vnd\.pgrst\.object/.test(String(req.headers.accept ?? ""));
    if (url.startsWith("/auth/v1/user")) return send(200, STUB_USER);
    if (url.startsWith("/auth/v1/token")) return send(200, SESSION);
    if (url.startsWith("/auth/v1/logout")) return send(204);
    if (url.startsWith("/rest/v1/creator_profiles")) {
      const row = { onboarding_completed_at: "2026-12-10T08:00:00Z" };
      return send(200, single ? row : [row]);
    }
    if (url.startsWith("/rest/v1/")) return send(200, single ? null : []);
    send(404, { message: "supabase stub: nothing here" });
  });
  await new Promise<void>((ok, no) => {
    server.once("error", no);
    server.listen(SUPABASE_STUB_PORT, "127.0.0.1", () => ok());
  });
  return {
    asked,
    close: () =>
      new Promise<void>((ok) => {
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
}
