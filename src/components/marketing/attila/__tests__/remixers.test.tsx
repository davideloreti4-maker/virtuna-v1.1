/** @vitest-environment happy-dom */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { handleOf } from "../ledger-data";
import { Remixers } from "../remixers";
import { REMIXERS } from "../remixers-data";
import { short } from "../scale";
import { WORDS } from "../words";

afterEach(cleanup);

const PUBLIC = join(process.cwd(), "public");
const tabs = () => screen.getAllByRole("tab");
const shownPair = () => screen.getByRole("tabpanel");

describe("these creators are printing views, remixing viral videos (owner 2026-12-08)", () => {
  it("says it in two tones; under the pair, VolumeReel's switcher: each creator's remix, small, its plays under it", () => {
    render(<Remixers />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("These creators are printing millions. Remixing viral videos.");
    expect(screen.getByRole("tablist")).toHaveAccessibleName(WORDS.remixers.tabs);
    // a tab says who it is to a reader; on screen, the remix's frame and its plays
    expect(tabs().map((t) => t.getAttribute("aria-label"))).toEqual([
      "Nick DiGiovanni, 13.8M followers",
      "Dude Dans, 2.6M followers",
      "Eitan Bernath, 2.3M followers",
      "Feel Good Foodie, 2.1M followers",
    ]);
    expect(tabs().map((t) => t.textContent)).toEqual(REMIXERS.map((r) => short(r.remix.plays)));
    REMIXERS.forEach((r, i) => expect(tabs()[i]!.querySelector("img")).toHaveAttribute("src", r.remix.img));
    // the switcher stands under the pairs
    const list = screen.getByRole("tablist");
    for (const panel of document.querySelectorAll('[role="tabpanel"]')) expect(panel.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens on the first creator: the viral post they remade beside their remake, each opening its post, with its plays and its @", () => {
    render(<Remixers />);
    expect(tabs()[0]).toHaveAttribute("aria-selected", "true");
    const pair = shownPair();
    const r = REMIXERS[0]!;
    // who: the creator picked, their name and followers, over the pair
    expect(pair.querySelector("p")!.textContent).toBe("Nick DiGiovanni 13.8M followers");
    const [left, right] = within(pair).getAllByRole("link");
    expect(left).toHaveAttribute("href", r.original.url);
    expect(right).toHaveAttribute("href", r.remix.url);
    expect(left).toHaveAccessibleName(WORDS.remixers.see(handleOf(r.original), WORDS.remixers.original, short(r.original.plays)));
    expect(right).toHaveAccessibleName(WORDS.remixers.see(handleOf(r.remix), WORDS.remixers.remix, short(r.remix.plays)));
    // a strong chip on each: which side, and its plays (VolumeReel's "Viral post · 861K views"); its @ at the foot
    expect(left!.textContent).toBe(`Viral post${short(r.original.plays)}${handleOf(r.original)}`);
    expect(right!.textContent).toBe(`Remix${short(r.remix.plays)}${handleOf(r.remix)}`);
    expect(left).toHaveAttribute("data-which", "original");
    expect(right).toHaveAttribute("data-which", "remix");
    for (const a of [left!, right!]) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a.getAttribute("rel")).toContain("noopener");
    }
    // the clips fetch nothing at first: their sources wait in data-src until the clip is on screen (strip-clips.tsx)
    for (const v of pair.querySelectorAll("video")) {
      expect(v.getAttribute("src")).toBeNull();
      expect(v).toHaveAttribute("preload", "none");
      expect(v.muted).toBe(true);
    }
    expect(document.querySelectorAll('[role="tabpanel"][hidden]')).toHaveLength(REMIXERS.length - 1);
  });

  it("switches on a tap and with the arrow keys, wrapping, taking the focus along (a tab list)", () => {
    render(<Remixers />);
    fireEvent.click(tabs()[1]!);
    expect(shownPair()).toHaveAttribute("data-remixer", "dude-dans");
    act(() => tabs()[1]!.focus());
    fireEvent.keyDown(tabs()[1]!, { key: "ArrowLeft" });
    expect(shownPair()).toHaveAttribute("data-remixer", "nick");
    fireEvent.keyDown(tabs()[0]!, { key: "ArrowLeft" });
    expect(shownPair()).toHaveAttribute("data-remixer", REMIXERS.at(-1)!.id);
    expect(document.activeElement).toBe(tabs().at(-1));
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Remixers />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("the remixers' data (remixers-data.ts): real, public, checked", () => {
  it("pairs a creator's public TikTok post with the viral post it remakes, by someone else, posted earlier", () => {
    for (const r of REMIXERS) {
      for (const p of [r.original, r.remix]) expect(p.url).toMatch(/^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+$/);
      // someone else's post, and an earlier one (TikTok ids grow with time)
      expect(handleOf(r.original)).not.toBe(handleOf(r.remix));
      expect(BigInt(r.original.url.split("/").at(-1)!) < BigInt(r.remix.url.split("/").at(-1)!)).toBe(true);
      expect(r.followers).toBeGreaterThan(1_000_000);
    }
    // most followers first; the owner's pick (2026-12-08): no competitor, no celebrity under big deals
    expect(REMIXERS.map((r) => r.followers)).toEqual([...REMIXERS.map((r) => r.followers)].sort((a, b) => b - a));
    expect(REMIXERS.map((r) => r.name)).not.toContain("Kallaway");
    expect(REMIXERS.map((r) => r.name)).not.toContain("Khaby Lame");
  });

  it("serves each clip from public/landing/remix: a short mp4 and its first frame", () => {
    for (const r of REMIXERS) {
      for (const p of [r.original, r.remix]) {
        expect(p.img).toBe(p.video.replace(/\.mp4$/, ".webp"));
        expect(statSync(`${PUBLIC}${p.video}`).size).toBeLessThan(300_000);
        expect(readFileSync(`${PUBLIC}${p.video}`).subarray(4, 8).toString("ascii")).toBe("ftyp");
        expect(readFileSync(`${PUBLIC}${p.img}`).subarray(8, 12).toString("ascii")).toBe("WEBP");
      }
    }
  });
});
