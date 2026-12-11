"use client"

import * as React from "react"
import { XIcon } from "lucide-react"
import { Dialog as SheetPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look"

function Sheet({ ...props }: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

/*
 * The phone's sheet (new look, owner 2026-12-10: the Claude iOS app's look on every phone screen), measured
 * on its "Add to session" and "Select model" sheets, half and full height (828×1792 @2x screenshots):
 * - Its ground is the page's own (#151515 in dark), with no rim and no shadow; behind it the page dims to
 *   52% (#151515 to #0b0b0b): a black scrim at 48%.
 * - Half height it floats 8 from the screen's sides and foot, its corners round (36 at the top, 32 at the
 *   foot: circles fitted to the app's edge profile). Full height (content that would not fit floating) it
 *   meets the sides and the foot, round at the top only (38), its top `BAR_ROOM` (12, shell/band.ts) under
 *   the page's: where the bars' buttons start, as the app's full sheet starts where its header's buttons do.
 * - The grabber: 60 × 4, 6 under the top edge, the ink at 32% (#5b5b5e there).
 * - Then the caller's bar (`PhoneSheetBar`, shell/phone-sheet.tsx: the ✕, the title, an action) and the
 *   content, which scrolls under the bar, 20 from the sides and the foot.
 * All of it below 768 only (`max-md:`); the `!` beats the `next:` look's classes, whose `:is()` outranks a
 * media variant. A caller draws it by passing `bar`, from its phone branch.
 */
const PHONE_SHEET = cn(
  "max-md:inset-x-2! max-md:bottom-2! max-md:max-h-[calc(100dvh-20px)] max-md:gap-0 max-md:overflow-hidden",
  "max-md:rounded-t-[36px]! max-md:rounded-b-[32px]! max-md:border-0! max-md:bg-background! max-md:shadow-none!",
  "max-md:data-[detent=full]:inset-x-0! max-md:data-[detent=full]:bottom-0! max-md:data-[detent=full]:top-3 max-md:data-[detent=full]:max-h-none max-md:data-[detent=full]:rounded-t-[38px]! max-md:data-[detent=full]:rounded-b-none!",
)
/** The dimmed page behind the phone's sheet (dark: the app's 52%; light keeps the look's scrim). */
const PHONE_SCRIM = "max-md:dark:bg-black/48!"
/** The grabber, drawn by the phone's sheet over its top edge. */
const PHONE_GRABBER = "max-md:absolute max-md:left-1/2 max-md:top-1.5 max-md:m-0 max-md:h-1 max-md:w-[60px] max-md:-translate-x-1/2 max-md:bg-foreground/[0.32]"
/** Floating, the sheet keeps this much of the screen free: `BAR_ROOM` (12) above it and 8 under it. */
const FLOAT_ROOM = 20

/**
 * Whether the phone's sheet is full height: its content would not fit floating. Measured on the content
 * itself (`inner`), so the full sheet's stretched body does not keep it full once the content shrinks.
 * `inner` is the content's node held in state, not a ref: the portal draws the sheet a commit after
 * `SheetContent` first renders, and an effect on a ref would have run before it existed.
 */
function useFullHeight(
  sheet: React.RefObject<HTMLElement | null>,
  body: React.RefObject<HTMLElement | null>,
  inner: HTMLElement | null,
): boolean {
  const [full, setFull] = React.useState(false)
  React.useLayoutEffect(() => {
    if (!inner) return
    const measure = () => {
      const s = sheet.current, b = body.current
      if (!s || !b) return
      const natural = s.offsetHeight - b.clientHeight + inner.offsetHeight
      setFull(natural > window.innerHeight - FLOAT_ROOM)
    }
    measure()
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    ro?.observe(inner)
    window.addEventListener("resize", measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [sheet, body, inner])
  return full
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        // --z-modal-backdrop (300), matching dialog.tsx. At the old z-50 this scrim
        // lost to the sidebar's --z-sidebar (250) and dimmed the content while
        // leaving the nav lit — see CommandPalette.tsx for the measured case.
        "fixed inset-0 z-[var(--z-modal-backdrop)] bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 next:bg-scrim",
        className
      )}
      {...props}
    />
  )
}

/**
 * The grab handle as a control (new look): a 28 tall band across the sheet with the handle 10 down it
 * (where it is drawn). A tap, or a pull down of 24 or more that starts on it, dismisses. Pointer only:
 * Escape is the keyboard's way, and the band stays hidden from assistive tech.
 *
 * Why 28 tall and not `tap-44`: the band spans the sheet's full width, is for a pointer only, and sits
 * directly under the scrim, which dismisses too, so the area that closes the sheet is far larger than
 * 44; Escape closes it from the keyboard. A taller band would make taps on the title's top edge close
 * the sheet.
 */
function SheetHandleZone({ onDismiss, phone = false }: { onDismiss: () => void; phone?: boolean }) {
  const startY = React.useRef<number | null>(null)
  // A drag that dismissed: pointer capture makes the band the target of its `pointerup`, so the browser
  // then fires `click` on it too. That click is the same gesture, not a second dismissal.
  const dragDismissed = React.useRef(false)
  return (
    <div
      data-slot="sheet-handle-zone"
      aria-hidden
      onPointerDown={(e) => {
        startY.current = e.clientY
        dragDismissed.current = false
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerUp={(e) => {
        const from = startY.current
        startY.current = null
        if (from !== null && e.clientY - from >= 24) {
          dragDismissed.current = true
          onDismiss()
        }
      }}
      onClick={() => {
        if (dragDismissed.current) {
          dragDismissed.current = false
          return
        }
        onDismiss()
      }}
      // The phone's sheet: the band lies over its top 20, above the bar (the ✕ starts 20 down), not in the flow.
      className={cn("flex h-7 w-full shrink-0 cursor-grab touch-none justify-center", phone && "max-md:absolute max-md:inset-x-0 max-md:top-0 max-md:z-[1] max-md:h-5")}
    >
      <div data-slot="sheet-handle" className={cn("mt-2.5 h-[5px] w-[38px] rounded-full bg-foreground-muted/50", phone && PHONE_GRABBER)} />
    </div>
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  onHandleDismiss,
  overlayClassName,
  bar,
  bodyClassName,
  fullHeight = true,
  ref,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
  /** New look, bottom sheet: a tap on the grab handle, or a pull down from it, dismisses. */
  onHandleDismiss?: () => void
  /** Classes for this sheet's scrim (new look: a sheet opened over another one stands a layer above it).
   *  None: the scrim exactly as before. */
  overlayClassName?: string
  /** New look, bottom sheet, the phone's: its bar (`PhoneSheetBar`). With it the sheet takes the Claude app's
   *  frame below 768 (`PHONE_SHEET`) and its children scroll under the bar, 20 from the sides and the foot.
   *  A caller passes it from its phone branch only. */
  bar?: React.ReactNode
  /** The phone's sheet: classes for the content's box (the 20 at the sides and the foot by default). */
  bodyClassName?: string
  /** The phone's sheet: false keeps it floating however tall its content (it scrolls inside a height the
   *  caller caps: the editor's captions leave the video in sight). Default true. */
  fullHeight?: boolean
}) {
  const phone = bar !== undefined && side === "bottom"
  const sheetRef = React.useRef<HTMLDivElement | null>(null)
  const bodyRef = React.useRef<HTMLDivElement | null>(null)
  const [inner, setInner] = React.useState<HTMLDivElement | null>(null)
  const full = useFullHeight(sheetRef, bodyRef, phone && fullHeight ? inner : null)
  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      sheetRef.current = node
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [ref],
  )
  return (
    <SheetPortal>
      <SheetOverlay className={cn(phone && PHONE_SCRIM, overlayClassName)} />
      <SheetPrimitive.Content
        ref={setRef}
        data-slot="sheet-content"
        data-side={side}
        data-detent={phone ? (full ? "full" : "half") : undefined}
        className={cn(
          // --z-modal (400), above its own backdrop (300) and above the chrome.
          "fixed z-[var(--z-modal)] flex flex-col gap-4 bg-background shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:animate-in data-[state=open]:duration-500",
          // Next look (spec §4.5, §7): card surface, slides over 300ms on ease-out-quart.
          "next:bg-float next:ease-[var(--ease-out-quart)] next:data-[state=open]:duration-300",
          side === "right" &&
            "inset-y-0 right-0 h-full w-3/4 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm",
          side === "left" &&
            "inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm",
          side === "top" &&
            "inset-x-0 top-0 h-auto border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
          side === "bottom" &&
            "inset-x-0 bottom-0 h-auto border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom next:rounded-t-4xl next:border-t-0 next:shadow-[var(--shadow-sheet)]",
          phone && PHONE_SHEET,
          className
        )}
        {...props}
      >
        {NEW_LOOK_ENABLED && side === "bottom" &&
          (onHandleDismiss ? (
            <SheetHandleZone onDismiss={onHandleDismiss} phone={phone} />
          ) : (
            <div
              data-slot="sheet-handle"
              aria-hidden
              className={cn("mx-auto mt-2 h-[5px] w-[38px] shrink-0 rounded-full bg-foreground-muted/50", phone && PHONE_GRABBER)}
            />
          ))}
        {phone ? (
          <>
            {bar}
            <div ref={bodyRef} data-slot="sheet-body" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div ref={setInner} className={cn("px-5 pb-5", bodyClassName)}>
                {children}
              </div>
            </div>
          </>
        ) : (
          children
        )}
        {showCloseButton && (
          <SheetPrimitive.Close className="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-secondary">
            <XIcon className="size-4" />
            <span className="sr-only">Close</span>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-semibold text-foreground", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
