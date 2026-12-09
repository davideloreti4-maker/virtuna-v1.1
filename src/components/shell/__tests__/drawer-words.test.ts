import { describe, expect, it } from "vitest";
import { DRAWER_WORDS } from "../drawer-words";

describe("DRAWER_WORDS", () => {
  it("holds the drawer's own words", () => {
    expect(DRAWER_WORDS).toEqual({
      openMenu: "Open menu",
      menu: "Menu",
      search: "Search chats",
      viewAll: "View all",
      running: "running",
    });
  });
});
