/**
 * Proposal 19's property: a test narrowing a name runs as the `match` taking the same value apart,
 * over generated values, patterns and ways of writing the test (`is`, `is not`, `not`, an early
 * return, `and`/`or`/`elif`).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../stdlib/prelude/prelude.test-kit.ts';

/** What `main` gives for `body` (as a `String`) beside `declarations`. */
const gives = (body: string, declarations = ''): Promise<unknown> =>
  mainGives('String', body, declarations);

/** The lines of `fn f(<params>) -> <result>` with `body` indented under it. */
const fn = (params: string, result: string, ...body: readonly string[]): string =>
  `fn f(${params}) -> ${result}:\n${body.map((line) => `  ${line}`).join('\n')}\n`;

interface Shape {
  readonly pattern: string;
  /** What the branch where the test holds does, written over the name `v`. */
  readonly holds: string;
}

const shapes: readonly Shape[] = [
  { pattern: 'Int', holds: '`i${v + 1}`' },
  { pattern: 'String', holds: '`s${v + "!"}`' },
  { pattern: 'Bool', holds: '`b${not v}`' },
  { pattern: 'None', holds: '"none"' },
  { pattern: '1', holds: '`one${v + 1}`' },
  { pattern: '"a"', holds: '`a${v + "!"}`' },
];

const values = fc.constantFrom('0', '1', '2', '"a"', '"b"', 'true', 'false', 'none');

/** How a test is written, over a subject `x`, with `holds`/`fails` bodies reading `v`. */
const forms = {
  isThen: (p: string, h: string, f: string) => `if x is ${p}: ${h} else: ${f}`,
  isNotElse: (p: string, h: string, f: string) => `if x is not ${p}: ${f} else: ${h}`,
  notIs: (p: string, h: string, f: string) => `if not (x is ${p}): ${f} else: ${h}`,
  earlyIs: (p: string, h: string, f: string) => `if x is ${p}: return ${h}\n${f}`,
  earlyIsNot: (p: string, h: string, f: string) => `if x is not ${p}: return ${f}\n${h}`,
  andOr: (p: string, h: string, f: string) =>
    `if (x is ${p} and true): ${h} elif x is not ${p} or false: ${f} else: ${f}`,
} as const;

const formNames = Object.keys(forms) as (keyof typeof forms)[];

describe('a test runs as the match taking the same value apart', () => {
  it('over generated values, patterns and forms', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...shapes),
        fc.constantFrom(...formNames),
        fc.array(values, { minLength: 1, maxLength: 6 }),
        async (shape, form, inputs) => {
          const holds = shape.holds.replaceAll('v', 'x');
          const fails = '`other${x}`';
          const tested = fn(
            'x: Int | String | Bool | None',
            'String',
            ...forms[form](shape.pattern, holds, fails).split('\n'),
          );
          const matched = fn(
            'x: Int | String | Bool | None',
            'String',
            'match x:',
            `  case ${shape.pattern} as v: ${shape.holds}`,
            '  case v: `other${v}`',
          );
          const body = inputs.map((each) => `f(${each})`).join(' + ');
          const viaMatch = await gives(body, matched);
          const viaTest = await gives(body, tested);
          expect({ form, shape, viaTest }).toEqual({ form, shape, viaTest: viaMatch });
        },
      ),
      { numRuns: 30 },
    );
  }, 120_000);
});
