"use client";

import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

import { MarkdownBlockRenderer } from "@/components/thread/markdown-block";

import { PROSE } from "./answer-card";

/**
 * A plain answer (thread feel §4.5; film `.txt`, `.w` and `.acts`).
 *
 * - While it streams: each word is its own `.word-in` span (`rehypeWords`, after the sanitiser), so a
 *   new word fades in over 240 ms. The whole text is parsed again on every token, but react-markdown
 *   keys an element's children by tag and place (`span-0`, `span-1`, …), so a word already shown keeps
 *   its node and is not faded again. Read politely, as the turn's text part was.
 * - Once it has ended: today's markdown markup, unchanged (no word spans). Copy is not drawn here: it
 *   lives in the turn's action row (`TurnActions`, `turn-actions.tsx`), with Try again and the versions
 *   (chat regenerate and edit §6.3).
 *
 * Both sit in the turn's wrapper for a text part: today's 15 px and 68ch measure at the drawing's
 * 22 leading, in proportional figures so a hyphen stays tight.
 */

/** The few hast fields this step reads and writes (hast's own types are not a direct dependency). */
interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/** Text in these stays whole: a sample of code is copied and read as it is, not word by word. */
const WHOLE = new Set(["code", "pre"]);

function wrapWords(node: HastNode): void {
  if (!node.children || (node.type === "element" && WHOLE.has(node.tagName ?? ""))) return;
  const children: HastNode[] = [];
  for (const child of node.children) {
    if (child.type !== "text" || typeof child.value !== "string") {
      wrapWords(child);
      children.push(child);
      continue;
    }
    // Runs of spaces stay text between the words, so lines still break where they did.
    for (const piece of child.value.split(/(\s+)/)) {
      if (piece === "") continue;
      children.push(
        /^\s/.test(piece)
          ? { type: "text", value: piece }
          : { type: "element", tagName: "span", properties: { className: ["word-in"] }, children: [{ type: "text", value: piece }] },
      );
    }
  }
  node.children = children;
}

/** A rehype step: every word of the tree outside `code` and `pre` in its own `<span class="word-in">`. */
export function rehypeWords() {
  return (tree: HastNode) => {
    wrapWords(tree);
  };
}

/** The wrapper the turn gives a text part. */
const TEXT_PART = `${PROSE} [&_.md]:leading-[22px]`;

export function StreamedAnswer({ text, live }: { text: string; live: boolean }) {
  if (!live) {
    return (
      <div className={TEXT_PART}>
        <MarkdownBlockRenderer block={{ type: "markdown", props: { text } }} />
      </div>
    );
  }
  return (
    <div aria-live="polite" className={TEXT_PART}>
      {/* `MarkdownBlockRenderer`'s own box, with the word step after its sanitiser. */}
      <div className="md max-w-[68ch] text-prose">
        <ReactMarkdown rehypePlugins={[rehypeSanitize, rehypeWords]}>{text}</ReactMarkdown>
      </div>
    </div>
  );
}
