import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { PICS } from "../hero/film-markup";
import { SCENES } from "../hero/film-script";
import { EXAMPLE_CLIP, EXAMPLE_CLIP_FIRST, EXAMPLE_CLIP_POSTER, provenPic, SAMPLE } from "../sample";

/* Every picture the landing asks for must be a file in public/landing, and every file there must be asked for. */
const PUBLIC = fileURLToPath(new URL("../../../../../public", import.meta.url));
const SRC = fileURLToPath(new URL("..", import.meta.url));

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.(tsx?|css)$/.test(f) && !f.split(/[\\/]/).includes("__tests__"))
  .map((f) => ({ f: f.split(/[\\/]/).join("/"), text: readFileSync(join(SRC, f), "utf8") }));

/** The paths written out in full in the code. */
const literal = sources.flatMap(({ text }) => [...text.matchAll(/["'`(](\/landing\/[\w./-]+\.\w+)/g)].map((m) => m[1]!));
/** The paths the code builds from data. */
const built = [...SAMPLE.proven.map((p) => provenPic(p.img)), ...SCENES.map((_, k) => PICS.scene(k))];
const asked = new Set([...literal, ...built]);
/* every file, the mock proof's own folder (landing/mock: proof-data.ts) included */
const served = readdirSync(join(PUBLIC, "landing"), { recursive: true, encoding: "utf8" })
  .map((f) => f.split(/[\\/]/).join("/"))
  .filter((f) => !f.split("/").some((part) => part.startsWith(".")) && /\.\w+$/.test(f));

describe("the landing's pictures", () => {
  it("finds every picture it asks for in public/landing", () => {
    expect(literal.length).toBeGreaterThan(0);
    const missing = [...asked].filter((p) => !served.includes(p.replace(/^\/landing\//, "")));
    expect(missing).toEqual([]);
  });

  it("writes each picture's path in one place only", () => {
    const twice = literal.filter((p, i) => literal.indexOf(p) !== i);
    expect(twice).toEqual([]);
  });

  it("builds paths from data only where this test resolves them", () => {
    const builders = sources.filter(({ text }) => /\/landing\/[\w.-]*\$\{/.test(text)).map(({ f }) => f);
    expect(builders.sort()).toEqual(["hero/film-markup.ts", "sample.ts"]);
  });

  it("serves nothing it does not ask for", () => {
    const unused = served.filter((f) => !asked.has(`/landing/${f}`));
    expect(unused).toEqual([]);
  });

  it("keeps the example clip under 1.5 MB, with a still cover, and the hero's tile on the clip's first frame", () => {
    expect(statSync(join(PUBLIC, EXAMPLE_CLIP)).size).toBeLessThan(1.5 * 1024 * 1024);
    expect(EXAMPLE_CLIP_POSTER).toMatch(/\.webp$/);
    expect(PICS.clip).toBe(EXAMPLE_CLIP);
    /* the tile rests on the frame the clip starts on (not the cover, which is a second in): a play starts without a cut */
    expect(PICS.poster).toBe(EXAMPLE_CLIP_FIRST);
    expect(EXAMPLE_CLIP_FIRST).not.toBe(EXAMPLE_CLIP_POSTER);
    expect(statSync(join(PUBLIC, EXAMPLE_CLIP_FIRST)).size).toBeLessThan(60 * 1024);
  });
});
