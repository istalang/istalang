/**
 * A String as a literal spells it (§3.1): what tooling that writes Istalang source (a lockfile, a
 * manifest edit) quotes values with. The escapes are the spec's: a backslash, a double quote and
 * the common control characters by name, every other control character by its code point, so any
 * text round-trips through the scanner.
 */

const named: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  '"': '\\"',
  '\n': '\\n',
  '\t': '\\t',
  '\r': '\\r',
};

/** The first character that isn't a control character, and the one after the printable ones. */
const firstPrintable = 0x20;
const deleteCharacter = 0x7f;
const hexadecimal = 16;

/** `text` as a double-quoted String literal. */
export function stringLiteralOf(text: string): string {
  let spelled = '"';
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    spelled +=
      named[character] ??
      (code < firstPrintable || code === deleteCharacter
        ? `\\u{${code.toString(hexadecimal)}}`
        : character);
  }
  return `${spelled}"`;
}
