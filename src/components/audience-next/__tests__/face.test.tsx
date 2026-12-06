/** @vitest-environment happy-dom */
/**
 * Face — an audience's face (spec 2026-12-06-audience-insight-first-design §7): a picture, round, or the initial on
 * a plain tile; the platform's badge outside the initial's box. jsdom-like DOMs do no layout, so the badge's
 * geometry is checked here on `badgePlace`, the numbers the component draws with; the drawn boxes were measured in
 * a browser at every size the app uses (22, 36, 40, 48, 64) with no overlap.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { Face, badgePlace } from "../face";

afterEach(cleanup);

const PHOTO = "https://proj.supabase.co/storage/v1/object/public/avatars/account/tiktok/leo.makes.jpg";

/** The initial's box on a face of `size`: one em of `round(size × 0.4)`, centred (what `FaceBody` draws). */
const letterBox = (size: number) => {
  const em = Math.round(size * 0.4);
  return { top: (size - em) / 2, bottom: (size + em) / 2 };
};

describe("badgePlace: the badge never covers the initial", () => {
  const SIZES = Array.from({ length: 81 }, (_, i) => 16 + i); // 16 … 96

  it("at every size from 16 to 96, the badge's box with its ring starts below the initial's box", () => {
    for (const size of SIZES) {
      const b = badgePlace(size);
      const ringTop = size + b.bottom - b.size - b.ring; // the badge hangs `bottom` past the face's bottom edge
      expect(ringTop, `size ${size}`).toBeGreaterThanOrEqual(letterBox(size).bottom);
    }
  });

  it("the sizes the app draws: 22 in Compare and the pill, 36 in the switcher, 40 on the cards, 64 while reading", () => {
    expect(badgePlace(22)).toEqual({ size: 10, ring: 1.5, right: 2, bottom: 5 });
    expect(badgePlace(36)).toEqual({ size: 13, ring: 2, right: 2, bottom: 4 });
    expect(badgePlace(40)).toEqual({ size: 14, ring: 2, right: 2, bottom: 4 });
    expect(badgePlace(64)).toEqual({ size: 18, ring: 2, right: 2, bottom: 2 });
  });

  it("a badge stays legible (10 px at the least, 18 at the most) and hangs sideways no more than 2 px", () => {
    for (const size of SIZES) {
      const b = badgePlace(size);
      expect(b.size).toBeGreaterThanOrEqual(10);
      expect(b.size).toBeLessThanOrEqual(18);
      expect(b.right).toBe(2);
      expect(b.bottom).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("Face", () => {
  it("no picture: the initial on a plain tile, not a disc", () => {
    const { container } = render(<Face face={{ initial: "L", picture: null, platform: null }} size={22} />);
    const face = container.querySelector<HTMLElement>("[data-face]")!;
    expect(face.dataset.face).toBe("letter");
    expect(face).toHaveTextContent("L");
    expect(face.querySelector("img")).toBeNull();
    expect(face.className).not.toContain("rounded-full");
    expect(face.style.borderRadius).toBe("6px");
  });

  it("the tile's corners follow the design system's radii by size", () => {
    const radius = (size: number) => {
      const { container } = render(<Face face={{ initial: "N", picture: null, platform: null }} size={size} />);
      const r = container.querySelector<HTMLElement>("[data-face]")!.style.borderRadius;
      cleanup();
      return r;
    };
    expect([22, 36, 40, 48, 64].map(radius)).toEqual(["6px", "8px", "12px", "12px", "16px"]);
  });

  it("a picture: round, over the initial", () => {
    const { container } = render(<Face face={{ initial: "L", picture: PHOTO, platform: "tiktok" }} size={40} />);
    const face = container.querySelector<HTMLElement>("[data-face]")!;
    expect(face.dataset.face).toBe("picture");
    expect(face.className).toContain("rounded-full");
    expect(face.style.borderRadius).toBe("");
    expect(face.querySelector("img")).toHaveAttribute("src", PHOTO);
    expect(face).toHaveTextContent("L");
  });

  it("a picture that fails: the tile with the initial, never a broken image", () => {
    const { container } = render(<Face face={{ initial: "L", picture: PHOTO, platform: "tiktok" }} size={40} />);
    fireEvent.error(container.querySelector("img")!);
    const face = container.querySelector<HTMLElement>("[data-face]")!;
    expect(face.querySelector("img")).toBeNull();
    expect(face.dataset.face).toBe("letter");
    expect(face.style.borderRadius).toBe("12px");
  });

  it("the badge sits outside the face's own element, where badgePlace puts it, its ring thinner on a small face", () => {
    const at = (size: number) => {
      const { container } = render(<Face face={{ initial: "N", picture: null, platform: "tiktok" }} size={size} />);
      const badge = container.querySelector<HTMLElement>("[data-platform-badge]")!;
      const place = badge.parentElement!;
      const out = {
        inFace: badge.closest("[data-face]") !== null,
        width: badge.style.width,
        right: place.style.right,
        bottom: place.style.bottom,
        thin: badge.className.includes("ring-[1.5px]"),
        thick: badge.className.includes("ring-2"),
      };
      cleanup();
      return out;
    };
    expect(at(22)).toEqual({ inFace: false, width: "10px", right: "-2px", bottom: "-5px", thin: true, thick: false });
    expect(at(40)).toEqual({ inFace: false, width: "14px", right: "-2px", bottom: "-4px", thin: false, thick: true });
  });

  it("no platform: no badge and no wrapper", () => {
    const { container } = render(<Face face={{ initial: "B", picture: null, platform: null }} size={40} />);
    expect(container.querySelector("[data-platform-badge]")).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("data-face", "letter");
  });
});
