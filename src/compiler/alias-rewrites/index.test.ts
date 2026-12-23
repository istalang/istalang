/** Only uniquely named methods and functions in a written namespace are automatically respelled. */
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { isProblem } from '../../foundation/diagnostics/diagnostic.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { writtenFunctionOf } from '../checker/surface/calls/resolved-call.ts';
import { checkProgram } from '../checker/wiring/program/program-checking.ts';
import type { ModuleId } from '../program/module-ids.ts';
import { programModule } from '../program/modules.ts';
import { idOf } from '../program/program.test-kit.ts';
import type { Program } from '../program/program.ts';
import { spanIn } from '../syntax/tree/positions.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';
import { aliasOccurrenceAt, aliasReplacementsOf, aliasRewriteOf } from './index.ts';

const id = idOf('main');

/** The occurrence of each alias hint the checker gives `module`, in the hints' order. */
function occurrencesOf(program: Program, module: ModuleId) {
  return checkProgram(program)
    .diagnosticsOf(module)
    .flatMap(({ code, span }) =>
      code === 5146 ? (aliasOccurrenceAt(checkProgram(program), module, span.start) ?? []) : [],
    );
}
function inspect(main: string, files: Readonly<Record<string, string>> = {}, previous?: Program) {
  const program = stdProgramOf({ main, ...files }, previous);
  const { tree } = programModule(program, id);
  const edits = [...aliasReplacementsOf(checkProgram(program), id)].map(([node, text]) => ({
    span: spanIn(tree, node.span),
    text,
  }));
  return {
    program,
    text: edits
      .toSorted((a, b) => b.span.start - a.span.start)
      .reduce(
        (text, { span, text: word }) => text.slice(0, span.start) + word + text.slice(span.end),
        main,
      ),
    reasons: occurrencesOf(program, id).map((use) => {
      const result = aliasRewriteOf(checkProgram(program), id, use);
      return result.kind === 'refused' ? result.reason : undefined;
    }),
  };
}

it('selects each domain’s std spelling and keeps the written futures namespace', () => {
  const source = `from '/std/futures' import * as fs
fn array(xs: Array<Int>): xs.any(predicate: fn n: n > 2) and xs.all(fn n: n > 0)
live async fn future(xs: Array<Future<Result<Int,String>, Live>>):
  const a = fs.some(xs)
  const b = fs.every(xs)`;
  const { text, reasons } = inspect(source);
  expect(reasons).toEqual([undefined, undefined, undefined, undefined]);
  expect(text).toContain('xs.some(test: fn n: n > 2) and xs.every(fn n: n > 0)');
  expect(text).toContain('fs.any(xs)');
  expect(text).toContain('fs.all(xs)');
});

it('records a candidate’s target and written name before a call can resolve', () => {
  const source = `fn original(value: Int) -> Int: value
@AliasFor{"original"} fn old(item: Int) -> Int
fn complete(): old(1)
fn missing(): old()`;
  const program = stdProgramOf({ main: source });
  const { tree } = programModule(program, id);
  const checker = checkProgram(program);
  const names = nodesUnder(tree, tree.root).flatMap((node) => {
    if (node.kind !== 'Call') {
      return [];
    }
    const body = checker.lookup.bodyHolding(id, node);
    return (
      body
        ?.candidatesAt(node)
        .map((candidate) => [
          candidate.function.name.text,
          writtenFunctionOf(candidate).name.text,
        ]) ?? []
    );
  });
  expect(names).toEqual([
    ['original', 'old'],
    ['original', 'old'],
  ]);
});

it('finds the canonical method using the receiver’s exact numeric constant', () => {
  const source = `from '/std/decimal' import Decimal
fn amount(self: Decimal, by: Decimal) -> Decimal: self + by
@AliasFor{"amount"} fn adjusted(self: Decimal, addition: Decimal) -> Decimal
const exact = 1.00000000000000001
fn total() -> Decimal: exact.adjusted(addition: 2.00000000000000002)`;
  expect(inspect(source).text).toBe(source.replace('exact.adjusted(addition:', 'exact.amount(by:'));
});

it('searches the other arguments’ static homes for a competing method', () => {
  const library = `from '/std/decimal' import Decimal
fn toFixed(self: Float, places: Decimal) -> String: "project"
@AliasFor{"toFixed"} fn display(self: Float, places: Decimal) -> String`;
  const source = `from '/pkg/lib' import display, toFixed
from '/std/decimal' import Decimal
const exact = 1.25000000000000001
fn literal() -> String: exact.display(2.50000000000000001)
fn materialized() -> String: exact.display(Decimal(2))`;
  expect(inspect(source, { lib: library }).reasons).toEqual([
    undefined,
    expect.stringContaining('overload'),
  ]);
});

const lib = `fn pair(first: Int, second: Int = 3) -> Int: first - second
@AliasFor{"pair"} fn old(left: Int, right: Int) -> Int`;

it('keeps free calls, function values, and syntax recovery as written', () => {
  const source = `${lib}
fn f(pair: fn(Int) -> Int) -> Int: old(2)
fn g() -> fn(Int, Int) -> Int: old`;
  expect(inspect(source).reasons).toHaveLength(1);
  expect(inspect(source).text).toBe(source);
  const broken = inspect(`${source}\nfn broken(`);
  expect(broken.reasons).toEqual([expect.stringContaining('syntax errors')]);
  expect(broken.text).toBe(`${source}\nfn broken(`);
});

it('explains competing overloads from an argument’s home module and private namespace targets', () => {
  const types = 'struct X\nfn canonical(self: X, key: 1) -> Int: 2';
  const helper =
    'from \'/pkg/types\' import X\nfn canonical(self: X, key: Int) -> Int: key\n@AliasFor{"canonical"} fn old(self: X, needle: Int) -> Int';
  const main =
    "from '/pkg/types' import X\nfrom '/pkg/helper' import old, canonical\nfn f(x: X) -> Int: x.old(needle: 1)";
  expect(inspect(main, { types, helper }).reasons).toEqual([expect.stringContaining('overload')]);
  const privateCall = "from '/pkg/lib' import * as ns\nfn f() -> Int: ns.old(1)";
  expect(inspect(privateCall, { lib: lib.replaceAll('pair', '_pair') }).reasons).toEqual([
    expect.stringContaining('unavailable'),
  ]);
});

it('keeps a method call whose target name also reads a callable field', () => {
  const source = `struct Box: canonical: fn(Int) -> Int
fn canonical(self: Box, key: Int) -> Int: key
@AliasFor{"canonical"} fn old(self: Box, n: Int) -> Int
fn f(box: Box) -> Int: box.old(1)`;
  expect(inspect(source).reasons).toEqual([expect.stringContaining('unavailable')]);
  expect(inspect(source).text).toBe(source);
});

it('translates namespace-call labels by bound position, preserving the call and reaching a fixed spelling', () => {
  fc.assert(
    fc.property(fc.integer(), fc.integer(), fc.boolean(), (a, b, reorder) => {
      const args = reorder ? `right: ${b}, left: ${a}` : `left: ${a}, right: ${b}`;
      const main = `from '/pkg/lib' import * as api\nfn f() -> Int: api.old(${args})\nfn broken() -> Int: "unrelated"`;
      const files = { lib };
      const before = inspect(main, files);
      expect(before.text).toBe(
        main.replace('api.old', 'api.pair').replace('left:', 'first:').replace('right:', 'second:'),
      );
      const after = inspect(before.text, files, before.program);
      expect(after.text).toBe(before.text);
      const selected = (result: typeof before) => {
        const { tree } = programModule(result.program, id);
        const call = nodesUnder(tree, tree.root).find((node) => node.kind === 'Call');
        const selectedCall =
          call && checkProgram(result.program).lookup.bodyHolding(id, call)?.callsAt(call)[0];
        return selectedCall;
      };
      const original = selected(before);
      const rewritten = selected(after);
      expect(original?.function.name.text).toBe('pair');
      expect(rewritten?.function).toBe(original?.function);
      expect(rewritten?.binding).toEqual(original?.binding);
    }),
    { numRuns: 16 },
  );
});

it.each([
  { generic: 'v: &T', specific: 'v: &X', parameter: 'x: &X', argument: '&x' },
  { generic: 'v: &T', specific: 'v: &X', parameter: 'x: &X', argument: 'v: &x' },
  {
    generic: '...vs: Array<T>',
    specific: '...vs: Array<X>',
    parameter: 'xs: Array<X>',
    argument: '...xs',
  },
])(
  'keeps the alias when $argument would find a more-specific overload in X’s module',
  ({ generic, specific, parameter, argument }) => {
    const provider = `fn fresh<T>(self: Int, ${generic}) -> Int: 1
@AliasFor{"fresh"} fn past<T>(self: Int, ${generic}) -> Int`;
    const types = `struct X\nfn fresh(self: Int, ${specific}) -> Int: 2`;
    const main = `from '/pkg/lib' import past, fresh\nfrom '/pkg/types' import X\nfn f(n: Int, ${parameter}) -> Int: n.past(${argument})`;
    const original = inspect(main, { lib: provider, types });
    const proposed = inspect(main.replace('n.past(', 'n.fresh('), { lib: provider, types });
    for (const [program, owner] of [
      [original.program, idOf('lib')],
      [proposed.program, idOf('types')],
    ] as const) {
      const checker = checkProgram(program);
      const { tree } = programModule(program, id);
      const call = nodesUnder(tree, tree.root).find((node) => node.kind === 'Call');
      const selected = call && checker.lookup.bodyHolding(id, call)?.callsAt(call)[0];
      expect(checker.diagnosticsOf(id).filter(isProblem)).toEqual([]);
      expect(selected && checker.moduleOf(selected.function)).toBe(owner);
    }
    expect(original.text).toBe(main);
    expect(original.reasons).toEqual([expect.stringContaining('reference or spread')]);
    const qualified = main
      .replace('import past, fresh', 'import * as ns')
      .replace('n.past(', 'ns.past(n, ');
    expect(inspect(qualified, { lib: provider, types }).text).toBe(
      qualified.replace('ns.past(', 'ns.fresh('),
    );
  },
);

it('honors the private namespace access of the importing module', () => {
  const source = "from '/pkg/lib' import * as ns\nfn f() -> Int: ns.old(1)";
  const provider = 'fn _real(n: Int) -> Int: n\n@AliasFor{"_real"} fn old(n: Int) -> Int';
  for (const file of ['main', 'main.test.ista']) {
    const module = idOf(file);
    const program = stdProgramOf({ [file]: source, lib: provider });
    const [use] = occurrencesOf(program, module);
    const result = use && aliasRewriteOf(checkProgram(program), module, use);
    const outcome = result?.kind === 'rewrite' ? [...result.replacements.values()] : result?.kind;
    expect(outcome).toEqual(file === 'main' ? 'refused' : ['_real']);
  }
});
