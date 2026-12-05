"use client";

import { useMemo } from "react";

import CortexCanvas from "@/components/audience-lens/CortexCanvas";
import { hashSeed } from "@/lib/brain/cortex-sim";

import { SAMPLE } from "../../sample";
import { boldAt } from "./brain-bold";

/** The parcel borders' drift (it never changes a value), fixed by the example account. */
const SEED = hashSeed(SAMPLE.creator.handle);

/**
 * The app's 3D brain for the panel, in the result page's dark porcelain look (the landing draws the app dark),
 * painting the panel's four signals at second `t`. It turns slowly while `moving`; still, it draws only when its
 * picture changes. Loaded on its own (next/dynamic in brain.tsx), so three.js and the mesh come only when the panel
 * is near.
 */
export default function BrainCanvas({ t, moving, onReady }: { t: number; moving: boolean; onReady: () => void }) {
  const bold = useMemo(() => boldAt(t), [t]);
  return <CortexCanvas seed={SEED} bold={bold} t={t} look="porcelain-dark" reducedMotion={!moving} onReady={onReady} />;
}
