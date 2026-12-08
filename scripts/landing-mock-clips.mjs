#!/usr/bin/env node
/**
 * The landing's mock videos (owner 2026-12-08: "add mock videos", then "I want to see what it looks like"): free stock
 * clips from Pexels (the Pexels licence: free to use, no attribution needed), chosen without faces, so no real creator
 * stands under the example names and view counts. Six for the Results panes (three example creators x the video posted on
 * a guess / the one tested first: the guessed one plainer, the tested one livelier), three for the founder's post tiles.
 * Each is cut to 6 s, muted, small (the strip's clips are 288 x 512), with its first frame as its still.
 *
 *   1. download each `src` below (the 360p or 640p file Pexels serves) into one folder as src-<name>.mp4
 *   2. node scripts/landing-mock-clips.mjs <that folder>   → public/landing/mock/<name>.{mp4,webp}
 *
 * Needs ffmpeg and cwebp on the PATH.
 */
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const OUT = resolve(import.meta.dirname, "../public/landing/mock");
const SECONDS = 6;

/** 9:14, the Results pane's shape (sections.module.css .pane); 2:1, the founder's tile (.fposts li). */
const PANE = { w: 288, h: 448 };
const TILE = { w: 320, h: 160 };

/** name → its Pexels video, where the cut starts (s), and its shape */
const CLIPS = [
  // Maya R. (cooking on a budget): a pot on the stove / meal-prep boxes
  { name: "r1-g", pexels: 37876543, src: "https://videos.pexels.com/video-files/37876543/16070275_360_640_24fps.mp4", at: 4, box: PANE },
  { name: "r1-t", pexels: 7250817, src: "https://videos.pexels.com/video-files/7250817/7250817-sd_360_640_25fps.mp4", at: 1, box: PANE },
  // Jordan K. (lifting): a weight stack / barbell plates
  { name: "r2-g", pexels: 34324809, src: "https://videos.pexels.com/video-files/34324809/14541644_360_640_50fps.mp4", at: 2, box: PANE },
  { name: "r2-t", pexels: 30311697, src: "https://videos.pexels.com/video-files/30311697/12994044_360_640_50fps.mp4", at: 0.5, box: PANE },
  // Priya S. (trips): a rainy plane window / the wing over a city
  { name: "r3-g", pexels: 13879888, src: "https://videos.pexels.com/video-files/13879888/13879888-sd_360_640_30fps.mp4", at: 6, box: PANE },
  { name: "r3-t", pexels: 18934517, src: "https://videos.pexels.com/video-files/18934517/18934517-sd_360_640_30fps.mp4", at: 3, box: PANE },
  // the founder's posts (builds things, tries things): a 3D printer, a chisel on wood, soldering
  { name: "f1", pexels: 19378586, src: "https://videos.pexels.com/video-files/19378586/19378586-sd_640_360_25fps.mp4", at: 3, box: TILE },
  { name: "f2", pexels: 4480557, src: "https://videos.pexels.com/video-files/4480557/4480557-sd_640_360_30fps.mp4", at: 3, box: TILE },
  { name: "f3", pexels: 7314033, src: "https://videos.pexels.com/video-files/7314033/7314033-sd_960_506_25fps.mp4", at: 4, box: TILE },
];

const from = process.argv[2];
if (!from) throw new Error("usage: node scripts/landing-mock-clips.mjs <folder with src-<name>.mp4>");

for (const c of CLIPS) {
  const src = join(from, `src-${c.name}.mp4`);
  const mp4 = join(OUT, `${c.name}.mp4`);
  // fill the box, centred, then crop to it
  const fit = `scale=${c.box.w}:${c.box.h}:force_original_aspect_ratio=increase,crop=${c.box.w}:${c.box.h},fps=24`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(c.at), "-t", String(SECONDS), "-i", src, "-vf", fit,
    "-c:v", "libx264", "-profile:v", "main", "-preset", "veryslow", "-crf", "27", "-pix_fmt", "yuv420p", "-an", "-movflags", "+faststart", mp4]);
  // the still: the clip's own first frame, so a play starts without a cut
  const png = join(from, `${c.name}.png`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-frames:v", "1", png]);
  execFileSync("cwebp", ["-quiet", "-q", "72", png, "-o", join(OUT, `${c.name}.webp`)]);
  console.log(`${c.name}  pexels.com/video/${c.pexels}`);
}
