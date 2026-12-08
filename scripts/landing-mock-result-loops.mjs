#!/usr/bin/env node
/**
 * The Results section's mock videos (owner 2026-12-08: "add mock videos", faceless stand-in loops): six short loops,
 * one per pane (three example creators x the video posted on a guess / the one tested first). No person, no footage,
 * no real post: soft warm-grey light drifting over the dark, in two "shots" with a cut between them, so each reads as a
 * short video playing and is plainly a stand-in. The one tested first is brighter and livelier than the one posted on a
 * guess. Drawn here frame by frame, deterministic (same output every run), encoded by ffmpeg.
 *
 *   node scripts/landing-mock-result-loops.mjs        → public/landing/mock/r{1,2,3}-{g,t}.{mp4,webp}
 *
 * Needs ffmpeg and cwebp on the PATH.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../public/landing/mock");
const W = 216; // 9:14, the pane's own shape (sections.module.css .pane)
const H = 336;
const FPS = 24;
const SHOT = 2 * FPS; // two shots of 2 s: a 4 s loop
const FRAMES = 2 * SHOT;

/** mulberry32: a small seeded generator, so every run draws the same loops */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One shot: a few soft lights, each drifting in a straight line, the frame slowly pushing in. */
function shot(rand, lively) {
  const n = 3 + Math.floor(rand() * 2);
  const lights = Array.from({ length: n }, () => {
    const x0 = 0.15 + rand() * 0.7;
    const y0 = 0.12 + rand() * 0.66;
    const reach = lively ? 0.16 : 0.08;
    return {
      x0,
      y0,
      x1: x0 + (rand() - 0.5) * reach,
      y1: y0 + (rand() - 0.5) * reach,
      r: 0.12 + rand() * 0.16,
      a: 0.45 + rand() * 0.55,
    };
  });
  return { lights, push: lively ? 0.1 : 0.04, top: rand() < 0.5 };
}

/** One frame in yuv420p: luma from the lights, a light warm cast in the chroma, a vignette and a little grain. */
function frame(s, t, look, seed) {
  const y = new Uint8Array(W * H);
  const u = new Uint8Array((W / 2) * (H / 2));
  const v = new Uint8Array((W / 2) * (H / 2));
  const zoom = 1 + s.push * t;
  const noise = rng(seed);
  const lum = new Float32Array(W * H);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      // the frame pushes in towards the middle
      const nx = (px / W - 0.5) / zoom + 0.5;
      const ny = (py / H - 0.5) / zoom + 0.5;
      let l = look.base + look.slope * (s.top ? 1 - ny : ny);
      for (const g of s.lights) {
        const cx = g.x0 + (g.x1 - g.x0) * t;
        const cy = g.y0 + (g.y1 - g.y0) * t;
        const dx = nx - cx;
        const dy = (ny - cy) * (H / W);
        l += look.gain * g.a * Math.exp(-(dx * dx + dy * dy) / (2 * g.r * g.r));
      }
      const vx = px / W - 0.5;
      const vy = py / H - 0.5;
      l *= 1 - 0.55 * (vx * vx + vy * vy);
      l += (noise() - 0.5) * 0.012;
      lum[py * W + px] = Math.min(1, Math.max(0, l));
    }
  }
  for (let i = 0; i < W * H; i++) y[i] = Math.round(16 + 219 * lum[i]);
  for (let cy = 0; cy < H / 2; cy++) {
    for (let cx = 0; cx < W / 2; cx++) {
      const i = cy * 2 * W + cx * 2;
      const l = (lum[i] + lum[i + 1] + lum[i + W] + lum[i + W + 1]) / 4;
      // warm in the light, neutral in the dark: the page's cream, never a hue of its own
      u[cy * (W / 2) + cx] = Math.round(128 - 9 * l);
      v[cy * (W / 2) + cx] = Math.round(128 + 11 * l);
    }
  }
  return Buffer.concat([y, u, v]);
}

const LOOKS = {
  /** posted on a guess: dim and flat, slow */
  g: { base: 0.06, slope: 0.04, gain: 0.2, lively: false },
  /** tested first: brighter, more contrast, more movement */
  t: { base: 0.08, slope: 0.07, gain: 0.46, lively: true },
};

const tmp = mkdtempSync(join(tmpdir(), "mock-loops-"));
try {
  for (const creator of [1, 2, 3]) {
    for (const which of ["g", "t"]) {
      const look = LOOKS[which];
      const rand = rng(creator * 97 + (which === "t" ? 13 : 5));
      const shots = [shot(rand, look.lively), shot(rand, look.lively)];
      const frames = [];
      for (let f = 0; f < FRAMES; f++) {
        const s = shots[f < SHOT ? 0 : 1];
        frames.push(frame(s, (f % SHOT) / (SHOT - 1), look, creator * 1000 + f));
      }
      const name = `r${creator}-${which}`;
      const mp4 = join(OUT, `${name}.mp4`);
      const enc = spawnSync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-",
          "-c:v", "libx264", "-profile:v", "main", "-preset", "veryslow", "-crf", "26", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", mp4],
        { input: Buffer.concat(frames), stdio: ["pipe", "inherit", "inherit"] },
      );
      if (enc.status !== 0) throw new Error(`ffmpeg failed on ${name}`);
      // the still: the loop's first frame, shown before the clip loads and wherever it does not play
      const png = join(tmp, `${name}.png`);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-frames:v", "1", png]);
      execFileSync("cwebp", ["-quiet", "-q", "72", png, "-o", join(OUT, `${name}.webp`)]);
      console.log(name);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
