// src/lib/engine/qwen/__tests__/roles.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALLOWED_MODELS, LEGACY, MODEL, ROLES, legacyModelEnvSet, roleEnvKey, roleModel, type Role } from "../roles";

const saved = { ...process.env };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  process.env = { ...saved };
});

describe("roles registry", () => {
  it("names only allowed models", () => {
    for (const [role, spec] of Object.entries(ROLES)) {
      expect(ALLOWED_MODELS.has(spec.model), `${role} → ${spec.model}`).toBe(true);
    }
  });

  it("keeps legacy models to Group A and Group B roles (moves pending)", () => {
    const legacy = new Set<string>(Object.values(LEGACY));
    for (const [role, spec] of Object.entries(ROLES)) {
      if (legacy.has(spec.model)) expect(["groupA", "groupB"], role).toContain(spec.group);
    }
  });

  // Pins "no behaviour change" for Part 1a-i: every role's default is what its call site sent before.
  it("defaults every role to the model its call site used on main 33981de10", () => {
    const today: Record<Role, string> = {
      chat: "qwen4-max",
      "chat.fallback": "qwen3.7-flash",
      "chat.anonymous": "qwen3.7-flash",
      "chat.analyze": "qwen3.7-flash",
      web: "qwen4-max",
      write: "qwen4-max",
      "write.fallback": "qwen3.7-flash",
      "remix.revise": "qwen3.7-flash",
      utility: "qwen3.8-flash",
      "grounding.adapt": "qwen3.7-flash",
      "grounding.extract": "qwen3.7-flash",
      "judge.checkable": "qwen3.7-flash",
      pillars: "qwen3.7-flash",
      "edit.agent": "qwen3.7-flash",
      "decode.live": "qwen3.7-flash",
      intelligence: "qwen3.7-flash",
      apollo: "qwen3.7-flash",
      fold: "qwen3.7-flash",
      "text.read": "qwen3.7-flash",
      characterize: "qwen3.7-flash",
      lanes: "qwen3.7-flash",
      simulate: "qwen3.7-flash",
      "pipeline.read": "qwen3.7-flash",
      "sim1.read": "qwen3.7-flash",
      "stimulus.vision": "qwen3.7-flash",
      "calibrate.synth": "qwen3.7-flash",
      "audience.watch": "qwen3.7-flash",
      "profile.bake.text": "qwen3.7-flash",
      "omni.video": "qwen3.5-omni-flash",
      "split.video": "qwen3.7-flash",
      "split.audio": "qwen3.5-omni-flash",
      asr: "qwen3-asr-flash",
      embedding: "text-embedding-v3",
    };
    for (const role of Object.keys(today) as Role[]) expect(roleModel(role), role).toBe(today[role]);
    expect(Object.keys(ROLES).sort()).toEqual(Object.keys(today).sort());
  });

  it("honours an allowed per-role env override, read at call time", () => {
    process.env[roleEnvKey("chat.anonymous")] = MODEL.flash;
    expect(roleEnvKey("chat.anonymous")).toBe("QWEN_ROLE_CHAT_ANONYMOUS");
    expect(roleModel("chat.anonymous")).toBe("qwen3.8-flash");
  });

  it("trims a padded override before checking it", () => {
    vi.stubEnv(roleEnvKey("pillars"), "  qwen3.8-flash\n");
    expect(roleModel("pillars")).toBe("qwen3.8-flash");
  });

  it("treats an empty override as unset, without a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv(roleEnvKey("lanes"), "");
    expect(roleModel("lanes")).toBe("qwen3.7-flash");
    vi.stubEnv(roleEnvKey("lanes"), "   ");
    expect(roleModel("lanes")).toBe("qwen3.7-flash");
    expect(warn).not.toHaveBeenCalled();
  });

  it("ignores an override naming a model outside the allowlist, and warns once per key", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv(roleEnvKey("fold"), "qwen3.7-plus");
    expect(roleModel("fold")).toBe("qwen3.7-flash");
    expect(roleModel("fold")).toBe("qwen3.7-flash");
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain("QWEN_ROLE_FOLD");
    expect(message).toContain("qwen3.7-plus");
    expect(message).toContain("qwen3.7-flash");
  });

  it("names the role when asked for one the registry does not have", () => {
    expect(() => roleModel("no.such.role" as never)).toThrow('unknown model role "no.such.role" (roles.ts)');
  });

  it("lists the retired model env vars that are still set", () => {
    // NODE_ENV: Next types it as required on NodeJS.ProcessEnv; it is not a retired var, so it is not listed.
    expect(legacyModelEnvSet({ NODE_ENV: "test", QWEN_REASONING_MODEL: "x", FOLD_MODEL: "", OTHER: "y" })).toEqual([
      "QWEN_REASONING_MODEL",
    ]);
  });
});
