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
 * `NEXT_PUBLIC_NEW_LOOK` is on. The lockup from the sidebar at display size: the coral mark and an ink
 * ATTILA (Krona One, as outlines) on the light page ground. Satori takes inline styles and literal colours only, so
 * the values mirror the light new-look tokens (background #f9f9f7, foreground #191918).
 *
 * Satori renders a variable font at its default instance (400), so `og-fonts/` holds static Inter
 * instances cut from `public/edit/fonts/inter/Inter.ttf` (opsz 32, subset to printable ASCII). The
 * name is outlines, so only the 400 for the line under it is loaded.
 */
export async function nextOgImage(line: string, size: { width: number; height: number }) {
  const regular = await fetch(new URL("./og-fonts/inter-400.ttf", import.meta.url)).then((r) => r.arrayBuffer());
  return new ImageResponse(<NextOgCard line={line} />, {
    ...size,
    fonts: [{ name: "Inter", data: regular, weight: 400, style: "normal" }],
  });
}

function NextOgCard({ line }: { line: string }) {
  const height = 160; // the logo: the capitals 104px tall, the mark 1.5 times that
  return (
    <div
      style={{
        background: "#f9f9f7",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "Inter",
      }}
    >
      <svg width={Math.round((height * LOCKUP_NEXT.width) / LOCKUP_NEXT.height)} height={height} viewBox={LOCKUP_VIEWBOX_NEXT}>
        <path d={MARK_PATH_NEXT} fill="#FF6363" transform={LOCKUP_MARK_TRANSFORM_NEXT} />
        <path d={WORDMARK_PATH_NEXT} fill="#191918" transform={LOCKUP_WORD_TRANSFORM_NEXT} />
      </svg>
      <div style={{ marginTop: 44, fontSize: 36, color: "rgba(25, 25, 24, 0.64)", letterSpacing: "-0.01em" }}>
        {line}
      </div>
    </div>
  );
}
