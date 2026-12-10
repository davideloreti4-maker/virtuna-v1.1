/** @vitest-environment happy-dom */
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// The flag is a build-time constant; the phone's sheet is a new-look part.
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { Sheet, SheetContent } from "@/components/ui/sheet";

import { PhoneSheetBar, SheetGroup, SheetTextAction } from "../phone-sheet";

afterEach(cleanup);

function PhoneSheet({ onOpenChange = () => {}, children = <button type="button">Inside</button> }: { onOpenChange?: (open: boolean) => void; children?: React.ReactNode }) {
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} bar={<PhoneSheetBar title="Skills" trailing={<SheetTextAction>Photos</SheetTextAction>} />}>
        {children}
      </SheetContent>
    </Sheet>
  );
}

const sheet = () => document.querySelector('[data-slot="sheet-content"]') as HTMLElement;

describe("the phone's sheet (SheetContent with a bar)", () => {
  it("draws the bar, then the content in a body that scrolls under it", () => {
    render(<PhoneSheet />);
    const bar = document.querySelector('[data-slot="sheet-bar"]') as HTMLElement;
    const body = document.querySelector('[data-slot="sheet-body"]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(body).not.toBeNull();
    // The bar comes before the body, and the caller's content is in the body.
    expect(bar.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(body.contains(screen.getByRole("button", { name: "Inside" }))).toBe(true);
    expect(body.className).toContain("overflow-y-auto");
  });

  it("is named by the bar's title, and its ✕ closes it through onOpenChange", () => {
    const onOpenChange = vi.fn();
    render(<PhoneSheet onOpenChange={onOpenChange} />);
    expect(screen.getByRole("dialog", { name: "Skills" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("takes the Claude app's frame on a phone only, and the scrim with it", () => {
    render(<PhoneSheet />);
    const classes = sheet().className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(["max-md:inset-x-2!", "max-md:bottom-2!", "max-md:bg-background!", "max-md:rounded-t-[36px]!"]));
    // Every class of the frame is a phone's: a desk is drawn as before.
    const added = classes.filter((c) => c.includes("detent") || c.includes("[36px]") || c.includes("[38px]") || c.includes("[32px]"));
    expect(added.every((c) => c.startsWith("max-md:"))).toBe(true);
    const scrim = document.querySelector('[data-slot="sheet-overlay"]') as HTMLElement;
    expect(scrim.className).toContain("max-md:dark:bg-black/48!");
  });

  it("floats half height; content that would not fit floating makes it full height", () => {
    // happy-dom lays nothing out: the content's height is stood in for, the rule is the sheet's own.
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get");
    height.mockImplementation(function (this: HTMLElement) {
      return this.textContent === "Tall" && this.parentElement?.dataset.slot === "sheet-body" ? window.innerHeight : 0;
    });
    try {
      render(<PhoneSheet>{<p>Short</p>}</PhoneSheet>);
      expect(sheet().dataset.detent).toBe("half");
      cleanup();
      render(<PhoneSheet>{<p>Tall</p>}</PhoneSheet>);
      expect(sheet().dataset.detent).toBe("full");
    } finally {
      height.mockRestore();
    }
  });

  it("a sheet without a bar is drawn as before: no frame, no body, no detent", () => {
    render(
      <Sheet open>
        <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined}>
          <p>Plain</p>
        </SheetContent>
      </Sheet>,
    );
    expect(sheet().dataset.detent).toBeUndefined();
    expect(document.querySelector('[data-slot="sheet-body"]')).toBeNull();
    expect(sheet().className).not.toContain("max-md:inset-x-2!");
  });
});

describe("SheetGroup", () => {
  it("puts a hairline between rows, from the words (20, or 53 after a glyph)", () => {
    const { container, rerender } = render(
      <SheetGroup>
        <span>One</span>
        <span>Two</span>
        <span>Three</span>
      </SheetGroup>,
    );
    let lines = container.querySelectorAll('[data-part="row-hairline"]');
    expect(lines).toHaveLength(2);
    expect(lines[0]!.className).toContain("left-5");
    rerender(
      <SheetGroup glyphs>
        <span>One</span>
        <span>Two</span>
      </SheetGroup>,
    );
    lines = container.querySelectorAll('[data-part="row-hairline"]');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.className).toContain("left-[53px]");
  });
});
