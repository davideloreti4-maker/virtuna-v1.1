"use client";
import { useSyncExternalStore } from "react";
import { cookieSaysOn } from "./switch";

const stay = () => () => {};

/** On / off once the page runs; null while server-rendering (render nothing that depends on it then). */
export function useFunnelOn(): boolean | null {
  return useSyncExternalStore<boolean | null>(stay, () => cookieSaysOn(document.cookie), () => null);
}
