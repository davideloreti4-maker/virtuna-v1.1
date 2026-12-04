/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Proof } from "../proof";
import { WORDS } from "../words";

afterEach(cleanup);

describe("Proof", () => {
  it("is not on the page while there is no real proof", () => {
    const { container } = render(<Proof />);
    expect(container.innerHTML).toBe("");
  });

  it("shows each creator's words, change and name once there is", () => {
    render(
      <Proof
        entries={[{ name: "A Creator", handle: "@a.creator", platform: "TikTok", quote: "It works.", before: "1K", after: "9K", measure: "average views", photo: "/x.jpg" }]}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: WORDS.proof.title })).toBeTruthy();
    expect(screen.getByText("It works.")).toBeTruthy();
    expect(screen.getByText("1K → 9K")).toBeTruthy();
    expect(screen.getByText("A Creator")).toBeTruthy();
  });
});
