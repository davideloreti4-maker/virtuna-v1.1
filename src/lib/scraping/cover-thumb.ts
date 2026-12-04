/**
 * The small copy of a cover (`src/lib/covers/thumb.ts` says why and where it lives): the original's
 * bytes, turned upright, scaled to `COVER_THUMB_WIDTH` wide (never up) and encoded as webp. Server only:
 * sharp is a native module (Next keeps it out of the bundles as an external).
 */
import sharp from "sharp";

import { COVER_THUMB_WIDTH } from "@/lib/covers/thumb";

/** webp at this quality is ~25-45 KB for a 540×960 cover; the eye cannot tell it from the original there. */
const QUALITY = 72;

/** The small copy's bytes. Throws when the bytes are not an image sharp can read (the caller keeps the original). */
export async function makeCoverThumb(original: Buffer): Promise<Buffer> {
  return sharp(original)
    .rotate()
    .resize({ width: COVER_THUMB_WIDTH, withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toBuffer();
}
