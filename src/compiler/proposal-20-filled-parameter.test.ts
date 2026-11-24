/**
 * Proposal 20, Rule 3 (§6.1, §6.5): a trailing lambda is the argument for the last parameter, which
 * must be function-typed; the arguments in parentheses fill the others as in any call. Through a
 * declaration the call is checked as `g(args, cb: lambda)`, through a function value the lambda is
 * its last positional argument. Each property draws a parameter list (required values, values with
 * defaults, an array rest, the callback last) and a call (positional, named, spread), then holds the
 * trailing form to that named form and to what Rule 3 says each parameter receives.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { joinedCalls, runMain } from '../../test/written-types.test-kit.ts';
import { reported } from './checker/check.test-kit.ts';

interface Shape {
  /** Values without a default, then values with one: §6.1 refuses a required one after a default. */
  readonly required: number;
  readonly defaulted: number;
  readonly rest: boolean;
}

interface Arguments {
  readonly positional: number;
  /** Indexes of value parameters given by name, each past the positional ones. */
  readonly named: readonly number[];
  readonly spread: boolean;
}

/** The value parameters' names, in order. */
const valueNames = ({ required, defaulted }: Shape) =>
  Array.from({ length: required + defaulted }, (_, index) => `v${index}`);

/** `g`'s parameters as declared, the callback last, and a body showing what each received. */
function parametersOf(shape: Shape): { readonly list: string; readonly shows: string } {
  const values = valueNames(shape).map((name, index) =>
    index < shape.required ? `${name}: Int` : `${name}: Int = ${10 + index}`,
  );
  const rest = shape.rest ? ['...more: Array<Int>'] : [];
  const shown = [
    ...valueNames(shape),
    ...(shape.rest ? ['more.reduce("", fn(text, x): text + " " + x)'] : []),
    'cb()',
  ];
  return {
    list: [...values, ...rest, 'cb: fn() -> Int'].join(', '),
    shows: `\`${shown.map((name) => `\${${name}}`).join(',')}\``,
  };
}

/** The arguments in parentheses, without the callback. */
function writtenArguments(args: Arguments): readonly string[] {
  return [
    ...Array.from({ length: args.positional }, (_, index) => String(100 + index)),
    ...(args.spread ? ['...[7, 8]'] : []),
    ...args.named.map((index) => `v${index}: ${200 + index}`),
  ];
}

/** What `g` shows for the call by Rule 3, or `undefined` where the call is refused. */
function expectedShow(shape: Shape, args: Arguments): string | undefined {
  const names = valueNames(shape);
  const overflow = Math.max(args.positional - names.length, 0);
  if ((overflow > 0 || args.spread) && !shape.rest) {
    return undefined;
  }
  const received = names.map((_, index) => {
    if (index < args.positional) {
      return 100 + index;
    }
    if (args.named.includes(index)) {
      return 200 + index;
    }
    return index >= shape.required ? 10 + index : undefined;
  });
  if (received.includes(undefined)) {
    return undefined;
  }
  const more = [
    ...Array.from({ length: overflow }, (_, index) => 100 + names.length + index),
    ...(args.spread ? [7, 8] : []),
  ];
  return [...received, ...(shape.rest ? [more.map((x) => ` ${x}`).join('')] : []), 9].join(',');
}

const shapes = fc.record({
  required: fc.nat(2),
  defaulted: fc.nat(2),
  rest: fc.boolean(),
});

/** A call on `shape`: some positional, a spread only where a rest takes it, names past them. */
const callsOn = (shape: Shape) => {
  const count = shape.required + shape.defaulted;
  return fc.nat(count + 1).chain((positional) =>
    fc.record({
      positional: fc.constant(positional),
      named: fc.subarray(
        Array.from({ length: Math.max(count - positional, 0) }, (_, i) => positional + i),
      ),
      spread: shape.rest ? fc.boolean() : fc.constant(false),
    }),
  );
};

/** How a callee of a shape is declared and called, by the kind of callee. */
interface Callee {
  readonly declarations: (shape: Shape) => readonly string[];
  /** The callee as written before its parentheses. */
  readonly head: string;
}

const box = 'struct Box { n: Int }';

const declared: Record<string, Callee> = {
  'a function': {
    declarations: (shape) => {
      const { list, shows } = parametersOf(shape);
      return [`fn g(${list}) -> String: ${shows}`];
    },
    head: 'g',
  },
  'a method': {
    declarations: (shape) => {
      const { list, shows } = parametersOf(shape);
      return [box, `fn g(self: Box, ${list}) -> String: ${shows}`];
    },
    head: 'Box{n: 0}.g',
  },
  "a callable struct's `op_call`": {
    declarations: (shape) => {
      const { list, shows } = parametersOf(shape);
      return [box, `fn op_call(self: Box, ${list}) -> String: ${shows}`];
    },
    head: 'box',
  },
};

/**
 * What each of `calls` shows when run after the lines `before` in a `main` beside `declarations`,
 * or `refused` for one that doesn't compile; those that do run in one program.
 */
async function shownBy(
  declarations: readonly string[],
  before: readonly string[],
  calls: readonly string[],
): Promise<readonly string[]> {
  const compiles = calls.map(
    (call) =>
      reported(
        [
          ...declarations,
          'fn main() -> String:',
          ...[...before, call].map((line) => `  ${line}`),
        ].join('\n'),
      ).codes.length === 0,
  );
  const running = calls.filter((_, index) => compiles[index]);
  const shown =
    running.length === 0
      ? []
      : String(
          await runMain('String', [...before, joinedCalls(running)].join('\n  '), declarations),
        ).split('|');
  return compiles.map((compiled) => (compiled ? (shown.shift() ?? 'missing') : 'refused'));
}

describe('the parameter a trailing lambda fills (Rule 3)', () => {
  it.each(Object.entries(declared))(
    'is the last one, on %s, as if named',
    async (_kind, callee) => {
      await fc.assert(
        fc.asyncProperty(
          shapes.chain((shape) => fc.tuple(fc.constant(shape), callsOn(shape))),
          async ([shape, args]) => {
            const declarations = [box, ...callee.declarations(shape)].filter(
              (line, index, all) => all.indexOf(line) === index,
            );
            const written = writtenArguments(args);
            const calls = [
              `${callee.head}(${written.join(', ')}) { 9 }`,
              `${callee.head}(${[...written, 'cb: fn(): 9'].join(', ')})`,
            ];
            const expected = expectedShow(shape, args) ?? 'refused';
            expect(await shownBy(declarations, ['const box = Box{n: 0}'], calls), calls[0]).toEqual(
              [expected, expected],
            );
          },
        ),
        { numRuns: 12 },
      );
    },
    60_000,
  );

  it('is the last positional argument of a function value', async () => {
    await fc.assert(
      fc.asyncProperty(fc.nat(3), fc.nat(4), async (count, given) => {
        const names = Array.from({ length: count }, (_, index) => `v${index}`);
        const shows = `\`${[...names, 'cb()'].map((name) => `\${${name}}`).join(',')}\``;
        const parameters = [...names.map((name) => `${name}: Int`), 'cb: fn() -> Int'];
        const value = `const g = fn(${parameters.join(', ')}) -> String: ${shows}`;
        const written = Array.from({ length: given }, (_, index) => String(100 + index));
        const calls = [
          `g(${written.join(', ')}) { 9 }`,
          `g(${[...written, 'fn(): 9'].join(', ')})`,
        ];
        const expected = given === count ? [...written, 9].join(',') : 'refused';
        expect(await shownBy([], [value], calls), calls[0]).toEqual([expected, expected]);
      }),
      { numRuns: 8 },
    );
  }, 60_000);

  it.each([
    ['an optional function', 'fn g(cb: (fn() -> Int)?) -> Int: 0'],
    ['a type parameter', 'fn g<F>(cb: F) -> Int: 0'],
    ['a value', 'fn g(cb: fn() -> Int, n: Int) -> Int: n'],
  ])('is refused where the last parameter is %s', (_name, declaration) => {
    const { codes } = reported([declaration, 'fn main() -> Int: g { 1 }'].join('\n'));
    expect(codes).toContain(5641);
  });

  it('reads a function type through an alias', () => {
    const declarations = ['type Callback = fn() -> Int', 'fn g(cb: Callback) -> Int: cb()'];
    expect(reported([...declarations, 'fn main() -> Int: g { 1 }'].join('\n')).codes).toEqual([]);
  });
});
