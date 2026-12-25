/**
 * Every place a comment is tried at (`commentPlacesAt`) in every formattable input, formatted twice: the exhaustive
 * form of the property src/formatter/comments/comments-anywhere.test.ts samples. Run by hand, a
 * slice at a time, since the whole of it is over an hour:
 *
 *   npm run sweep:comments -- <slice> <slices>
 *
 * It prints each family of failures once, by what went wrong and the shape of the lines around the
 * comment; a family fixed is pinned as an example of that property.
 */

import process from 'node:process';
import {
  type AddedComment,
  addsOnlyComment,
  commentPlacesAt,
  formattableInputs,
  roundTripOf,
  withComment,
} from '../src/formatter/format.test-kit.ts';
import { splitLines } from '../src/foundation/text/line-map.ts';

const [slice = 0, slices = 1] = process.argv.slice(2).map(Number);

/** What formatting `text` twice gets wrong; undefined where it formats to a fixed point. */
function failureOf(text: string): string | undefined {
  try {
    const { actual, expected } = roundTripOf(text);
    const differing = (['diagnostics', 'tree', 'comments', 'formattedAgain'] as const).find(
      (part) => JSON.stringify(actual[part]) !== JSON.stringify(expected[part]),
    );
    return differing;
  } catch (error) {
    return `throws: ${error instanceof Error ? error.message.replaceAll(/\d+/gu, 'N') : error}`;
  }
}

/** The lines of `text` around `addition`'s, for a reader to find the place by. */
function aroundOf(lines: readonly string[], { line }: AddedComment): string {
  return lines.slice(Math.max(0, line - 2), line + 2).join(' ⏎ ');
}

const cases = formattableInputs
  .filter((_, index) => index % slices === slice)
  .flatMap(({ name, text }) => {
    const lines = splitLines(text);
    return lines
      .flatMap((_, line) => commentPlacesAt(lines, line))
      .filter((addition) => addsOnlyComment(text, addition))
      .map((addition) => ({
        name,
        lines,
        addition,
        failure: failureOf(withComment(text, addition)),
      }));
  });
const failures = cases.filter(({ failure }) => failure !== undefined);
const families = new Map(
  failures.map(({ name, lines, addition, failure }) => {
    const around = aroundOf(lines, addition);
    return [
      `${failure} ${addition.indent === undefined} ${around.replaceAll(/\w+/gu, 'w')}`,
      `${failure} [${name}:${addition.line} indent=${addition.indent}] ${around}`,
    ];
  }),
);
const [tried, failed] = [cases.length, failures.length];
process.stdout.write(`slice ${slice} of ${slices}: tried ${tried}, failed ${failed}\n`);
for (const family of families.values()) {
  process.stdout.write(`${family}\n`);
}
process.exitCode = failed === 0 ? 0 : 1;
