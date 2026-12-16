/**
 * json.Json as a recursive union: a Json literal of any generated nesting is the value
 * `json.parse<Json>` reads from its JSON text, and survives a round trip through `json.stringify`.
 * The union's rules case by case are json.test.ista's.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';

const jsonImports = lines(
  "import * as json from '/std/json'",
  "import Json from '/std/json'",
  'fn parsed(text: String) -> Json:',
  '  match json.parse<Json>(text):',
  '    case Ok(value): value',
  '    case Err(error): panic(error.message)',
);

describe('property: Json literals of generated nesting equal json.parse<Json> of their text (§3, note 11)', () => {
  interface JsonPair {
    readonly istaLiteral: string;
    readonly jsonText: string;
  }

  const keyArb = fc.constantFrom('a', 'b', 'x_1', 'flag', 'nested');
  const strArb = fc.constantFrom('hello', '', 'world', 'ista');

  const jsonPairs: fc.Arbitrary<JsonPair> = fc.letrec<{ pair: JsonPair }>((tie) => ({
    pair: fc.oneof(
      { depthSize: 'small' },
      fc.constant({ istaLiteral: 'none', jsonText: 'null' }),
      fc.boolean().map((b) => ({ istaLiteral: String(b), jsonText: String(b) })),
      fc.integer({ min: -1000, max: 1000 }).map((n) => ({
        istaLiteral: String(n),
        jsonText: String(n),
      })),
      fc.integer({ min: -100, max: 100 }).map((n) => ({
        istaLiteral: `${n}.5`,
        jsonText: `${n}.5`,
      })),
      strArb.map((s) => ({
        istaLiteral: JSON.stringify(s),
        jsonText: JSON.stringify(s),
      })),
      fc.array(tie('pair'), { maxLength: 3 }).map((items) => ({
        istaLiteral: `[${items.map((item) => item.istaLiteral).join(', ')}]`,
        jsonText: `[${items.map((item) => item.jsonText).join(',')}]`,
      })),
      fc
        .uniqueArray(fc.tuple(keyArb, tie('pair')), {
          selector: ([key]) => key,
          maxLength: 3,
        })
        .map((entries) =>
          entries.length === 0
            ? { istaLiteral: '[:]', jsonText: '{}' }
            : {
                istaLiteral: `[${entries
                  .map(([key, val]) => `${JSON.stringify(key)}: ${val.istaLiteral}`)
                  .join(', ')}]`,
                jsonText: `{${entries
                  .map(([key, val]) => `${JSON.stringify(key)}:${val.jsonText}`)
                  .join(',')}}`,
              },
        ),
    ),
  })).pair;

  it('evaluates every generated Json literal to the same value as json.parse<Json> of its JSON text', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(jsonPairs, async ({ istaLiteral, jsonText }) => {
        const body = lines(
          `const literalValue: Json = ${istaLiteral}`,
          `const parsedValue: Json = parsed(${JSON.stringify(jsonText)})`,
          'const roundTripped: Json = parsed(json.stringify(literalValue))',
          'literalValue == parsedValue and literalValue == roundTripped',
        );
        expect(await mainGives('Bool', body, jsonImports)).toBe(true);
      }),
      { numRuns: 45 },
    );
  });
});
