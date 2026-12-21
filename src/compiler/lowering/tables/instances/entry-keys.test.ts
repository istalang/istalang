import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import type { Definition } from '../../../../definition/tables/index.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { type Checker, checkProgram } from '../../../checker/check.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { programModule } from '../../../program/modules.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { declaredFunctions } from '../../../syntax/declarations/functions.ts';
import { entryKeysOf } from './entry-keys.ts';

const overloadedStatics = `
struct Box { n: Int }

fn Box.build(n: Int) -> String: "one"

fn Box.build(s: String) -> String: "text"

fn Box.make() -> Box: Box{n: 0}

live async fn main() -> String: Box.build(1) + Box.build("s")
`;

const keyedAlike = /keyed alike/u;

/** The checker of a program whose `main` is `text`, and `main`'s functions in source order. */
function checkedMain(text: string) {
  const program = stdProgramOf({ main: text });
  const checker = checkProgram(program);
  const functions = declaredFunctions(programModule(program, idOf('main')).tree.root);
  return { checker, functions };
}

describe('entry keys of declarations', () => {
  it('give two static overloads two started functions', () => {
    const starts = compiledEncoded(overloadedStatics).definition.starts.filter(({ key }) =>
      key.includes('Box.build('),
    );
    expect(starts).toHaveLength(2);
    expect(new Set(starts.map((start) => start.function)).size).toBe(2);
  });

  it('refuse two declarations spelling one key', () => {
    const { checker, functions } = checkedMain(overloadedStatics);
    const [int, text] = functions;
    const keys = entryKeysOf(keyingAlike(checker));
    expect(int && keys.declaration(int)).toBeTypeOf('string');
    expect(text && (() => keys.declaration(text))).toThrow(keyedAlike);
  });
});

/** A program's items, each a declaration, its overloads apart, with lambdas of one type apart by code. */
const items = [
  'struct Box { n: Int }',
  'fn shape(n: Int) -> Int: n',
  'fn shape(s: String) -> Int: s.length()',
  [
    'fn lambdas() -> Array<Int>:',
    '  const first = fn(n: Int) -> Int: n',
    '  const second = fn(n: Int) -> Int: -n',
    '  [first(1), second(2)]',
  ].join('\n'),
  'fn Box.make() -> Box: Box{n: 1}',
  'live async fn main() -> Int: shape(1) + shape("a") + lambdas().length() + Box.make().n',
] as const;

/** Code inserted above an item: a comment, another function, an overload of one there. */
const insertions = [
  '# a note above',
  'fn extra() -> Int: 7',
  'fn shape(b: Bool) -> Int: 0',
] as const;

/** A lambda of another type than its siblings', inserted above them. */
const otherLambda = '  const other = fn(s: String) -> String: s';

/** The program of `items` with each of `inserted` above the item it names, and maybe `otherLambda`. */
function editedProgram(
  inserted: readonly { readonly at: number; readonly code: string }[],
  withLambda: boolean,
): string {
  return items
    .map((item, at) => {
      const above = inserted.filter((each) => each.at === at).map(({ code }) => `${code}\n`);
      const own = withLambda
        ? item.replace('fn lambdas() -> Array<Int>:', `$&\n${otherLambda}`)
        : item;
      return [...above, own].join('');
    })
    .join('\n\n');
}

/**
 * The keys a program persists instances by: each entry's own, but a shared one's, whose instances
 * are their dictionaries' members, keyed by theirs (design §1).
 */
function persistedKeys(definition: Definition): ReadonlySet<bigint> {
  const shared = new Set(definition.dictionaries.map((dictionary) => dictionary.function));
  const own = definition.functionKeys.filter((_, at) => !shared.has(at));
  return new Set([...own, ...definition.dictionaryKeys]);
}

describe('entry keys across edits above', () => {
  it('keep every key when code is inserted above a function, an overload or a lambda', {
    timeout: longTestTimeout,
  }, () => {
    const before = compiledEncoded(editedProgram([], false)).definition;
    const insertion = fc.record({
      at: fc.nat({ max: items.length - 1 }),
      code: fc.constantFrom(...insertions),
    });
    fc.assert(
      fc.property(
        fc.uniqueArray(insertion, { maxLength: 3, selector: ({ code }) => code }),
        fc.boolean(),
        (inserted, withLambda) => {
          const after = compiledEncoded(editedProgram(inserted, withLambda)).definition;
          expect([...persistedKeys(after)]).toEqual(
            expect.arrayContaining([...persistedKeys(before)]),
          );
          expect(after.typeKeys).toEqual(expect.arrayContaining([...before.typeKeys]));
        },
      ),
      { numRuns: 15 },
    );
  });
});

/** `checker`, its durable keys spelling every declaration alike, as a broken checker might. */
function keyingAlike(checker: Checker): Checker {
  const keys = overriding(checker.keys, { declaration: () => 'alike' });
  return overriding(checker, { keys });
}

/** `target`, answering each property of `overrides` with it instead. */
function overriding<Target extends object>(target: Target, overrides: Partial<Target>): Target {
  return new Proxy(target, {
    get: (own, property) => {
      if (Object.hasOwn(overrides, property)) {
        return Reflect.get(overrides, property);
      }
      const value: unknown = Reflect.get(own, property);
      return typeof value === 'function' ? value.bind(own) : value;
    },
  });
}
