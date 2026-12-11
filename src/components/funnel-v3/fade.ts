/**
 * A funnel screen's or a sheet step's entrance (spec 2026-12-11, F8): 200 ms of opacity, `motion-safe` only (reduced
 * motion shows it at once). tw-animate-css's `animate-in`; its keyframe holds no transform once it ends. Put it on an
 * element keyed by the step, so it plays each time the step changes.
 */
export const FADE_IN = "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200";
