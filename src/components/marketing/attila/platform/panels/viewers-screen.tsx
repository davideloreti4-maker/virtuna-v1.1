"use client";

import { useEffect } from "react";

import { AudienceScreen } from "./audience";

/**
 * Section 2's window: the app's Audience page for the example account (audience.tsx), drawn in the browser only once
 * the window comes near (app-window.tsx). `onReady` tells the player it is in the page.
 */
export default function ViewersScreen({ onReady }: { onReady?: () => void }) {
  useEffect(() => {
    onReady?.();
  }, [onReady]);
  return <AudienceScreen />;
}
