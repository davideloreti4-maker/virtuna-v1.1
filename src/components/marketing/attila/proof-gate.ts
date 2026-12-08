import "server-only";

/**
 * The one rule between proof-data.ts and a visitor: production never shows a mock entry as genuine.
 *
 * Mock entries (`mock: true`) are drawn everywhere except a production deploy (`VERCEL_ENV === "production"`, which
 * Vercel sets at build and at run time): on a Vercel preview, in a local build and in the tests they are drawn, each
 * marked "Mock". In production a section is handed its real entries only, and a section with none is not drawn.
 *
 * Server-only: the decision is made where the page is rendered, and a client part is handed the entries already
 * filtered. A browser never reads `VERCEL_ENV` (it is not public), so a client deciding by itself would show mocks.
 */
export function mockAllowed(env: string | undefined = process.env.VERCEL_ENV): boolean {
  return env !== "production";
}

/** The entries a visitor may see: every one outside production, the real ones in it. */
export function shown<T extends { mock?: boolean }>(list: readonly T[], allowMock: boolean = mockAllowed()): readonly T[] {
  return allowMock ? list : list.filter((e) => !e.mock);
}
