/**
 * The builds migration (20261210160000) indexes its foreign keys: `audience_builds.user_id` (the partial unique index
 * covers active rows only, and a user's delete cascades over all of them) and `funnel_leads.build_id` (a build's
 * delete sets it null on the lead). The file is read as written; it is applied by the owner, never here.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SQL = readFileSync(path.join(process.cwd(), "supabase/migrations/20261210160000_funnel_v3_builds.sql"), "utf8");

describe("funnel v3 builds migration", () => {
  it("indexes every audience_builds row by its user, not only the active ones", () => {
    expect(SQL).toMatch(/create index if not exists audience_builds_user_id_idx on public\.audience_builds \(user_id\);/);
  });

  it("indexes funnel_leads by its build, after the column exists", () => {
    const index = SQL.search(/create index if not exists funnel_leads_build_id_idx on public\.funnel_leads \(build_id\);/);
    expect(index).toBeGreaterThan(-1);
    expect(index).toBeGreaterThan(SQL.indexOf("add column if not exists build_id"));
  });
});
