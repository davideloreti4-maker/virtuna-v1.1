import { ImageResponse } from "next/og";

import {
  LOCKUP_MARK_TRANSFORM_NEXT,
  LOCKUP_NEXT,
  LOCKUP_VIEWBOX_NEXT,
  LOCKUP_WORD_TRANSFORM_NEXT,
  MARK_PATH_NEXT,
  WORDMARK_PATH_NEXT,
} from "./maven-logo";

/**
 * The new-look link preview (1200 x 630), drawn by `next/og` for both opengraph-image routes when
 * `NEXT_PUBLIC_NEW_LOOK` is on. The lockup from the sidebar at display size and nothing else (owner 2026-12-06: no
 * line under it): the coral mark and a light ATTILA (Krona One, as outlines) on the landing's dark ground (owner
 * 2026-12-05: app and landing are dark; light until then). Satori takes inline styles and literal colours only, so the
 * values mirror the landing's tokens (landing.module.css: page #111111, text #efefef). No text, so no font is loaded.
 */
export function nextOgImage(size: { width: number; height: number }) {
  return new ImageResponse(<NextOgCard />, size);
}

function NextOgCard() {
  const height = 160; // the logo: the capitals 104px tall, the mark 1.5 times that
  return (
    <div
      style={{
        background: "#111111",
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg width={Math.round((height * LOCKUP_NEXT.width) / LOCKUP_NEXT.height)} height={height} viewBox={LOCKUP_VIEWBOX_NEXT}>
        <path d={MARK_PATH_NEXT} fill="#FF6363" transform={LOCKUP_MARK_TRANSFORM_NEXT} />
        <path d={WORDMARK_PATH_NEXT} fill="#efefef" transform={LOCKUP_WORD_TRANSFORM_NEXT} />
      </svg>
    </div>
  );
}
