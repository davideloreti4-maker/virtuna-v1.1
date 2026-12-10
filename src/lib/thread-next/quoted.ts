/** What is said, in curly quotes; quotes it already carries are not doubled (the remix card's headline too). */
export function quoted(text: string): string {
  return `“${text.trim().replace(/^["“]+|["”]+$/g, "")}”`;
}
