/**
 * A named part of a program's file, which a page or the landing shows: the lines between
 * `# part: <name>` and `# end`, without the indentation they share, or, with no name, the file
 * without those marks. A host's JavaScript marks its parts with `//`.
 *
 * So what a reader sees is a piece of a program that is checked and tested whole, never a copy.
 */

const opening = /^\s*(?:#|\/\/) part: (?<name>\S+)$/u;
const closing = /^\s*(?:#|\/\/) end$/u;

export function programPart(text: string, name?: string): string {
  const lines = text.trimEnd().split('\n');
  if (name === undefined) {
    return dedented(lines.filter((line) => !(opening.test(line) || closing.test(line))));
  }
  const start = lines.findIndex((line) => opening.exec(line)?.groups?.name === name);
  if (start === -1) {
    throw new Error(`The program has no part named '${name}'.`);
  }
  const length = lines.slice(start + 1).findIndex((line) => closing.test(line));
  if (length === -1) {
    throw new Error(`The part '${name}' has no end.`);
  }
  return dedented(lines.slice(start + 1, start + 1 + length));
}

function dedented(lines: readonly string[]): string {
  const written = lines.filter((line) => line.trim() !== '');
  const shared = Math.min(...written.map((line) => line.length - line.trimStart().length));
  return lines
    .map((line) => line.slice(shared))
    .join('\n')
    .trim();
}
