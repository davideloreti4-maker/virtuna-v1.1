"use client";
import { useSyncExternalStore } from "react";
import { cookieSaysOn, cookieSaysV3On } from "./switch";

const stay = () => () => {};

/** v2 on / off once the page runs (off while v3 is on); null while server-rendering (render nothing that depends on
 *  it then). */
export function useFunnelOn(): boolean | null {
  return useSyncExternalStore<boolean | null>(stay, () => cookieSaysOn(document.cookie), () => null);
}

/** v3 on / off once the page runs; null while server-rendering. */
export function useFunnelV3On(): boolean | null {
  return useSyncExternalStore<boolean | null>(stay, () => cookieSaysV3On(document.cookie), () => null);
}
