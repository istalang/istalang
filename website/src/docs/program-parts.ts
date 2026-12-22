/**
 * A named part of a program's file, which a page or the landing shows: the lines between
 * `# part: <name>` and `# end`, without the indentation they share, or, with no name, the file
 * without those marks. A part may hold others. A host's JavaScript marks its parts with `//`.
 *
 * So what a reader sees is a piece of a program that is checked and tested whole, never a copy.
 */

const opening = /^\s*(?:#|\/\/) part: (?<name>\S+)$/u;
const closing = /^\s*(?:#|\/\/) end$/u;
/** The blank lines around a mark that is gone: one, as anywhere else. */
const gap = /\n{3,}/gu;

export function programPart(text: string, name?: string): string {
  const lines = text.trimEnd().split('\n');
  return dedented(
    (name === undefined ? lines : partOf(lines, name)).filter(
      (line) => !(opening.test(line) || closing.test(line)),
    ),
  );
}

/** The lines of the part `name`, the marks of those inside it included. */
function partOf(lines: readonly string[], name: string): readonly string[] {
  const start = lines.findIndex((line) => opening.exec(line)?.groups?.name === name);
  if (start === -1) {
    throw new Error(`The program has no part named '${name}'.`);
  }
  let open = 1;
  for (const [index, line] of lines.slice(start + 1).entries()) {
    open += Number(opening.test(line)) - Number(closing.test(line));
    if (open === 0) {
      return lines.slice(start + 1, start + 1 + index);
    }
  }
  throw new Error(`The part '${name}' has no end.`);
}

function dedented(lines: readonly string[]): string {
  const written = lines.filter((line) => line.trim() !== '');
  const shared = Math.min(...written.map((line) => line.length - line.trimStart().length));
  return lines
    .map((line) => line.slice(shared))
    .join('\n')
    .replaceAll(gap, '\n\n')
    .trim();
}
