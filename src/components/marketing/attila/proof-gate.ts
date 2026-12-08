import "server-only";

/**
 * The one rule between proof-data.ts and a visitor: a mock entry is never shown as genuine.
 *
 * THE SWITCH: production shows the mock proof too, every entry marked "Example" (owner 2026-12-08: "turn it on in
 * production", "we aren't launched"). It is on unless `LANDING_MOCK_PROOF=off`, the launch-day off switch. To take the mocks off the live
 * page, set that variable on Vercel and redeploy, or change the default below (`!== "off"` → `=== "on"`). `/` is
 * prerendered, so either is read at build time. When the real proof lands, replacing the entries in proof-data.ts is
 * still the whole change: a real entry passes whatever the switch says.
 *
 * Outside production (a Vercel preview, a local build, the tests) the mock entries are always drawn.
 * Wherever a mock is drawn it carries its visible "Example" tag (proof-parts.tsx MockTag; proof.test.tsx checks every one).
 *
 * Server-only: the decision is made where the page is rendered, and a client part is handed the entries already
 * filtered. A browser never reads these variables (they are not public), so a client deciding by itself could differ.
 */
export function mockProofLive(flag: string | undefined = process.env.LANDING_MOCK_PROOF): boolean {
  return flag !== "off";
}

/** Whether mock entries are drawn: everywhere but production, and in production while the switch is on. */
export function mockAllowed(env: string | undefined = process.env.VERCEL_ENV, live: boolean = mockProofLive()): boolean {
  return env !== "production" || live;
}

/** The entries a visitor may see: every one where mocks are allowed, the real ones only where they are not. */
export function shown<T extends { mock?: boolean }>(list: readonly T[], allowMock: boolean = mockAllowed()): readonly T[] {
  return allowMock ? list : list.filter((e) => !e.mock);
}
