/**
 * Functions named as values (§8.1, §6.4): with type arguments written after the name, every way
 * of naming a function takes them, the value is the function they instantiate, whatever types they
 * are, and hover shows it; one that may be several functions names each where it is declared. What such values check, refuse and run is a conformance test
 * (`test/conformance/06-functions/04-function-types-and-closures/`, `08-generics-and-traits/01-generics/`).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { textOf } from '../../../../../../foundation/text/span.ts';
import type { TypeApplication } from '../../../../../syntax/expressions/calls/index.ts';
import { diagnosedMain } from '../../../../check.test-kit.ts';
import { checkedMain } from '../../../../lookup/lookup.test-kit.ts';
import { typeText } from '../../../../types/text/type-text.ts';

const declarations = [
  'struct Box<T> { item: T }',
  'fn Box.of<T>(item: T) -> Box<T>: Box{item}',
  'fn listed<T>(value: T) -> Array<T>: [value]',
].join('\n');

const lib = 'fn listed<T>(value: T) -> Array<T>: [value]\n';

/** Types to write as type arguments, each as it is written and as messages print it. */
const writtenTypes = fc.constantFrom('Int', 'String', 'Array<Bool>', '(Int, String)', 'Float?');

/** Each way of naming a function given `type`, with the function type it is the value of. */
const namings = (type: string): readonly (readonly [string, string])[] => [
  [`listed<${type}>`, `sendable fn(${type}) -> Array<${type}>`],
  [`lib.listed<${type}>`, `sendable fn(${type}) -> Array<${type}>`],
  [`Box.of<${type}>`, `sendable fn(${type}) -> Box<${type}>`],
  [`Result.Ok<${type}, String>`, `sendable fn(${type}) -> Result<${type}, String>`],
];

/** The type checking `main` gave the value `naming` makes, alone in its body. */
function valueTypeOf(naming: string): string | undefined {
  const text = `import * as lib from '/pkg/lib'\n${declarations}\nfn main():\n  const value = ${naming}\n  _ = value\n`;
  const { checker, module, first } = checkedMain(text, { lib });
  const node = first('TypeApplication') as TypeApplication;
  const type = checker.lookup.bodyHolding(module, node)?.typeOf(node);
  return type && typeText(type);
}

describe('a function named as a value with type arguments', () => {
  it('is the function they instantiate, named plainly, through a namespace, a type or an enum', () => {
    fc.assert(
      fc.property(writtenTypes, (type) => {
        for (const [naming, expected] of namings(type)) {
          expect(valueTypeOf(naming)).toBe(expected);
        }
      }),
      { numRuns: 10 },
    );
  });

  it('is shown on hover as the function it instantiates', () => {
    const text = `${declarations}\nfn main():\n  const value = listed<Int>\n  _ = value\n`;
    const { checker, module, named } = checkedMain(text);
    const [denotation] = checker.lookup.denotationsOf(module, named('listed', 1));
    expect(denotation?.declared.kind).toBe('function');
    expect(denotation?.type && typeText(denotation.type)).toBe('sendable fn(Int) -> Array<Int>');
  });
});

describe('a function named as a value that may be several', () => {
  it('names each function it may be where that one is declared', () => {
    const text = [
      'struct Params { name: String }',
      'fn alt(p: Params) -> Int: 1',
      'fn alt(n: Int) -> Int: 2',
      'fn alt(s: String) -> String: s',
      'fn mk<P>(run: fn(P) -> Int) -> Int: 1',
      'fn several() -> Int: mk(alt)',
    ].join('\n');
    const { source, diagnostics } = diagnosedMain(text);
    expect(
      diagnostics.map(({ code, related }) => ({
        code,
        related: related.map(({ span, module }) => `${module}: ${textOf(source, span)}`),
      })),
    ).toEqual([{ code: 5503, related: ['/pkg/main: alt', '/pkg/main: alt'] }]);
    const [found] = diagnostics;
    const lines = found?.related.map(
      ({ span }) => source.text.slice(0, span.start).split('\n').length,
    );
    expect(lines).toEqual([2, 3]);
  });
});
