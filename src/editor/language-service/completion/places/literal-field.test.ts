/**
 * Completion inside a struct literal's braces offers exactly the fields it may set: a
 * corpus literal naming its type, emptied, offers fields which, each written in with a value that
 * fits any field, leave none unknown, missing or given twice.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { invalidPrograms, runPrograms } from '../../../../../test/corpus/programs.ts';
import { slowTestTimeout } from '../../../../../test/timeouts.ts';
import { checkProgram } from '../../../../compiler/checker/check.ts';
import type { FieldsLiteral } from '../../../../compiler/syntax/expressions/structs/index.ts';
import { spanIn } from '../../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../../compiler/syntax/tree/traversal.ts';
import { type MainProgram, mainProgram, programAt } from '../../language-service.test-kit.ts';
import { completionsAt } from '../index.ts';

/**
 * A field unknown to the literal's type (5013), one left without a value (5014), or one given twice
 * (5015).
 */
const fieldMistakes = new Set([5013, 5014, 5015]);

interface LiteralSite {
  readonly main: MainProgram;
  readonly literal: FieldsLiteral & { readonly type: NonNullable<FieldsLiteral['type']> };
}

/**
 * What the fields offered in `site`'s literal, emptied, leave wrong when each is written in: the
 * codes of the field mistakes reported in the literal.
 */
function fieldMistakesOf({ main, literal }: LiteralSite): readonly number[] {
  const { tree } = main;
  const { text } = tree.source;
  const { start, end } = spanIn(tree, literal.span);
  const open = text.indexOf('{', spanIn(tree, literal.type.span).end) + 1;
  const close = end - 1;
  const emptied = mainProgram(`${text.slice(0, open)}${text.slice(close)}`);
  const offered = completionsAt(emptied.program, emptied.module, open, { trigger: '{' });
  const items = offered
    .filter(({ kind }) => kind === 'field')
    .map(({ name }) => `${name}: panic("")`)
    .join(', ');
  const probed = mainProgram(`${text.slice(0, open)}${items}${text.slice(close)}`);
  const probedEnd = open + items.length + 1;
  return checkProgram(probed.program)
    .diagnosticsOf(probed.module)
    .filter(
      ({ code, span }) => fieldMistakes.has(code) && start <= span.start && span.end <= probedEnd,
    )
    .map(({ code }) => code);
}

/** The literals of `main` naming their type, written with their braces closed. */
function literalSites(main: MainProgram): readonly LiteralSite[] {
  const { tree } = main;
  return nodesUnder(tree, tree.root).flatMap((node) => {
    const isLiteral = node.kind === 'StructLiteral' || node.kind === 'NewStructLiteral';
    if (!isLiteral || node.type === undefined) {
      return [];
    }
    const closed = tree.source.text.charAt(spanIn(tree, node.span).end - 1) === '}';
    return closed ? [{ main, literal: { ...node, type: node.type } }] : [];
  });
}

describe('field completion offers exactly what a literal may set', () => {
  const corpusSites = [...runPrograms, ...invalidPrograms].flatMap(({ text }) =>
    literalSites(mainProgram(text)),
  );

  it('in the struct literals of the corpus', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(fc.constantFrom(...corpusSites), (site) => {
        expect(fieldMistakesOf(site)).toEqual([]);
      }),
      { numRuns: 30 },
    );
  });

  it("leaves out a one-field struct's field once an item gives it by position", () => {
    const fieldsOffered = (...lines: readonly string[]) => {
      const { program, module, offset } = programAt('struct Box:', '  value: Int', ...lines);
      return completionsAt(program, module, offset)
        .filter(({ kind }) => kind === 'field')
        .map(({ name }) => name);
    };
    expect(fieldsOffered('fn t(v: Int):', '  let b = Box{5, ‸}', '  0')).toEqual([]);
    expect(fieldsOffered('fn t(v: Int):', '  let b = Box{(v), ‸}', '  0')).toEqual([]);
    expect(fieldsOffered('fn t(v: Int):', '  let b = Box{‸}', '  0')).toEqual(['value']);
  });

  it("offers a one-field struct's unnamed value as an operand's start: no statement's word", () => {
    const { program, module, offset } = programAt(
      'struct Box:',
      '  value: Int',
      'fn t(v: Int):',
      '  let b = Box{‸}',
      '  0',
    );
    const words = completionsAt(program, module, offset)
      .filter(({ kind }) => kind === 'keyword')
      .map(({ name }) => name);
    expect(words).toEqual(expect.arrayContaining(['if', 'true', 'none']));
    expect(words).not.toEqual(expect.arrayContaining(['return']));
    expect(words).not.toEqual(expect.arrayContaining(['import']));
    expect(words).not.toEqual(expect.arrayContaining(['let']));
  });
});

describe("completion at a struct literal's item offers `for` where a struct comprehension may stand", () => {
  const offersFor = (request: { readonly trigger?: string }, ...lines: readonly string[]) => {
    const declared = ['struct Pair:', '  first: Int', '  second: Int', 'fn t(q: Pair) -> Pair:'];
    const { program, module, offset } = programAt(...declared, ...lines);
    return completionsAt(program, module, offset, request).some(
      ({ name, kind }) => name === 'for' && kind === 'keyword',
    );
  };

  it.each([
    ['the last item in braces', '  Pair{first: 1, ‸}'],
    ['the only item in braces', '  Pair{‸}'],
    ["an indented value's last entry", '  const p: Pair =', '    first: 1', '    ‸', '  p'],
    ["an anonymous struct's braces", '  const id = 1', '  const s = struct{id, ‸}', '  q'],
  ])('offers it at %s', (_place, ...lines) => {
    expect(offersFor({}, ...lines)).toBe(true);
  });

  it.each<[string, { readonly trigger?: string }, ...string[]]>([
    ['an entry with entries below', {}, '  const p: Pair =', '    ‸', '    second: 2', '  p'],
    ['an item beside a spread', {}, '  Pair{...q, ‸}'],
    ['an item after a comprehension', {}, '  Pair{for k, v in ...q: [k]: v, ‸}'],
    ['an item after every field given', {}, '  Pair{first: 1, second: 2, ‸}'],
    ["an indented map's key", {}, '  const m: Map<String, Int> =', '    "a": 1', '    ‸', '  q'],
    ['an item its `{` asked for', { trigger: '{' }, '  Pair{‸}'],
  ])("doesn't offer it at %s", (_place, request, ...lines) => {
    expect(offersFor(request, ...lines)).toBe(false);
  });

  it('offers nothing after a struct comprehension, the last item', () => {
    const declared = ['struct Pair:', '  first: Int', '  second: Int', 'fn t(q: Pair) -> Pair:'];
    const braces = programAt(...declared, '  Pair{for K in keyof(Pair): [K]: 1, ‸}');
    const indented = programAt(
      ...declared,
      '  const p: Pair =',
      '    for K in keyof(Pair): [K]: 1',
      '    ‸',
      '  p',
    );
    for (const { program, module, offset } of [braces, indented]) {
      expect(completionsAt(program, module, offset)).toEqual([]);
    }
  });
});
