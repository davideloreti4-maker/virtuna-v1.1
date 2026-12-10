// src/lib/engine/qwen/__tests__/thinking-explicit.test.ts
/**
 * Guard (engine program Part 1a-ii, spec §3.2): every chat request sends `enable_thinking`. The
 * qwen3.5–3.8 series and qwen4-max THINK when the field is missing (measured 2026-12-06 and
 * 2026-12-10, docs/engine/QWEN-CAPABILITIES.md: a small JSON call 2–3x slower, max_tokens ignored).
 *
 * A request is an object literal with both a `model` and a `messages` property. The nearest NAMED
 * function around it (or the module) must name `enable_thinking`: as a property, a property access
 * (`params.enable_thinking = false`) or an element access (`params["enable_thinking"]`). Found
 * through the TypeScript AST, so comments and prose never count.
 *
 * KNOWN_FLAGLESS: request sites that send no flag today. All are Group B (they feed a number creators
 * see), so changing their request waits for their Part 1b sample. An entry whose site now names the
 * flag (or is gone) fails the second test: delete the entry.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../../../../"); // src/

/** "<path under src>#<function>" → why it may send no flag. Group B only; each leaves in Part 1b. */
const KNOWN_FLAGLESS: Record<string, string> = {
  "lib/audience/enrich-signature.ts#watchHostedVideo": "audience.watch (Group B): flag set with its 1b sample",
  "lib/audience/profile-bake.ts#defaultWatchPersonVideo": "omni.video (Group B): flag set with its 1b sample",
  "lib/engine/qwen/omni-analysis.ts#analyzeVideoWithOmni": "omni.video (Group B): flag set with its 1b sample",
  "lib/engine/qwen/transcribe.ts#transcribeAudio": "asr (Group B): check qwen3-asr-flash accepts the field in its 1b sample before adding it",
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "__mocks__" || e.name === "node_modules" || relative(SRC, p) === "test") continue;
      out.push(...sourceFiles(p));
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const propName = (p: ts.ObjectLiteralElementLike, sf: ts.SourceFile): string | undefined =>
  p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : p.name?.getText(sf);

function isRequestLiteral(n: ts.Node, sf: ts.SourceFile): n is ts.ObjectLiteralExpression {
  if (!ts.isObjectLiteralExpression(n)) return false;
  const names = new Set(n.properties.map((p) => propName(p, sf)));
  return names.has("model") && names.has("messages");
}

/** The nearest enclosing function that has a name (declaration, method, or a function/arrow bound to a name). */
function namedScope(n: ts.Node, sf: ts.SourceFile): { node: ts.Node; name: string } {
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if ((ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) && p.name) return { node: p, name: p.name.getText(sf) };
    if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && p.parent) {
      const q = p.parent;
      if (ts.isVariableDeclaration(q) || ts.isPropertyAssignment(q) || ts.isPropertyDeclaration(q)) {
        return { node: p, name: q.name.getText(sf) };
      }
    }
  }
  return { node: sf, name: "<module>" };
}

function namesThinking(scope: ts.Node, sf: ts.SourceFile): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && propName(n, sf) === "enable_thinking") found = true;
    else if (ts.isPropertyAccessExpression(n) && n.name.text === "enable_thinking") found = true;
    else if (ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression) && n.argumentExpression.text === "enable_thinking") found = true;
    else ts.forEachChild(n, visit);
  };
  visit(scope);
  return found;
}

/** Every request site in src/ whose named scope never names `enable_thinking`, as "<file>#<function>". */
function flaglessSites(): string[] {
  const out = new Set<string>();
  for (const file of sourceFiles(SRC)) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (n: ts.Node): void => {
      if (isRequestLiteral(n, sf)) {
        const scope = namedScope(n, sf);
        if (!namesThinking(scope.node, sf)) out.add(`${relative(SRC, file)}#${scope.name}`);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return [...out].sort();
}

describe("enable_thinking guard", () => {
  const sites = flaglessSites();

  it("finds no request without enable_thinking outside the known Group B sites", () => {
    expect(sites.filter((s) => !(s in KNOWN_FLAGLESS))).toEqual([]);
  });

  it("keeps no stale entry in KNOWN_FLAGLESS", () => {
    expect(Object.keys(KNOWN_FLAGLESS).filter((k) => !sites.includes(k))).toEqual([]);
  });

  /** Whether the one request literal in `code` has a named scope that names the flag. */
  const scopeNamesThinking = (code: string): boolean => {
    const sf = ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true);
    let lit: ts.ObjectLiteralExpression | undefined;
    const find = (n: ts.Node): void => { if (isRequestLiteral(n, sf)) lit = n; ts.forEachChild(n, find); };
    find(sf);
    expect(lit, code).toBeDefined();
    return namesThinking(namedScope(lit!, sf).node, sf);
  };

  it("would catch a request without the flag (self-check)", () => {
    expect(scopeNamesThinking("async function f(ai){ return ai.chat.completions.create({ model: m, messages: [] }); }")).toBe(false);
    expect(scopeNamesThinking("function g(ai){ const p = { model: m, messages: [] }; (p as any).enable_thinking = false; return ai.create(p); }")).toBe(true);
  });

  it("reads the flag written inside the literal, quoted or not, or as shorthand (self-check)", () => {
    expect(scopeNamesThinking("function f(ai){ return ai.create({ model: m, messages: [], enable_thinking: false }); }")).toBe(true);
    expect(scopeNamesThinking('function f(ai){ return ai.create({ model: m, messages: [], "enable_thinking": false }); }')).toBe(true);
    expect(scopeNamesThinking("function f(ai, enable_thinking){ return ai.create({ model: m, messages: [], enable_thinking }); }")).toBe(true);
  });
});
