/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { ChatRow, type ChatRowData } from "@/components/library-next/chat-row";

import * as PHONE_LIST from "../phone-list";

afterEach(cleanup);

/**
 * Claude's list on a phone (`phone-list`): every class it hands out is a phone class, so a list that
 * takes it is unchanged from 768 (the desk keeps its own look; each PR proves it pixel by pixel).
 */
describe("phone-list", () => {
  it("hands out phone classes only", () => {
    const classes = Object.entries(PHONE_LIST).flatMap(([name, value]) => String(value).split(/\s+/).map((c) => [name, c] as const));
    expect(classes.length).toBeGreaterThan(10);
    expect(classes.filter(([, c]) => !c.startsWith("max-md:"))).toEqual([]);
  });

  it("a Library row takes it: 71 tall, title and line at Claude's sizes, the mark 24 beside the title", () => {
    const chat: ChatRowData = {
      id: "c1",
      title: "Hook formats, the $400 test",
      pinned: false,
      line: "3 hooks · tested 2h ago",
      lead: "hooks",
      stageWord: "Tested",
      frame: null,
      still: null,
      gauge: null,
    };
    const { container } = render(
      <ul>
        <ChatRow chat={chat} onOpen={() => {}} />
      </ul>,
    );
    const row = screen.getByRole("button", { name: chat.title });
    expect(row).toHaveClass(...PHONE_LIST.LIST_ROW.split(" "));
    expect(screen.getByText(chat.title)).toHaveClass(...PHONE_LIST.LIST_NAME.split(" "), "max-md:line-clamp-1");
    expect(container.querySelector("[data-part=mark]")).toHaveClass(...PHONE_LIST.LIST_MARK.split(" "));
    expect(document.getElementById(row.getAttribute("aria-describedby")!)).toHaveClass(...PHONE_LIST.LIST_LINE.split(" "));
  });
});
