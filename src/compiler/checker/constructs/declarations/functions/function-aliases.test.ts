/** The alias asks for a unique name before checking its signature, while calls use the ordinary target. */
import { expect, it } from 'vitest';
import { startToEnd, testRuntime } from '../../../../../runtime/runtime.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { compiledEncoded, mainDefinition } from '../../../../compile.test-kit.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkProgram } from '../../../check.ts';

it('calls a user module’s original function with the written labels, target defaults and concrete witnesses', async () => {
  const library = `fn _join<T: Stringable>(first: T, second: T = first) -> String:
  first.toString() + second.toString()
@AliasFor{"_join"} fn pair<U: Stringable>(left: U, right: U) -> String`;
  const main = `import pair from '/pkg/library'
live async fn main() -> Bool:
  const f: fn(Int) -> String = pair
  f(2) == "22" and pair(right: 3, left: 2) == "23"`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { library }))).toMatchObject({
    outcome: 'true',
  });
});

it('rejects an overloaded target even when exactly one signature matches', () => {
  const main = `fn pick(n: String) -> String: n
fn pick(n: Int) -> Int: n
@AliasFor{"pick"} fn other(n: Int) -> Int`;
  const program = stdProgramOf({ main });
  const checker = checkProgram(program);
  const module = idOf('main');
  const [alias] = checker.topLevelFunctions(module, 'other');
  expect(alias && checker.functionAliasOf(alias)).toBeUndefined();
  expect(checker.diagnosticsOf(module)).toMatchObject([
    { code: 5916, message: expect.stringContaining('overloaded') },
  ]);
});

it.each([
  ['missing target', '@AliasFor{"missing"} fn other(n: Int) -> Int'],
  ['wrong type', '@AliasFor{"identity"} fn other(n: String) -> Int'],
  ['own default', '@AliasFor{"identity"} fn other(n: Int = 3) -> Int'],
  ['implementation body', '@AliasFor{"identity"} fn other(n: Int) -> Int: n'],
  ['own warning', '@Warn{"old"} @AliasFor{"identity"} fn other(n: Int) -> Int'],
  ['entry role', '@AliasFor{"identity"} fn main(n: Int) -> Int'],
  [
    'indirect target',
    '@AliasFor{"other"} fn another(n: Int) -> Int\n@AliasFor{"identity"} fn other(n: Int) -> Int',
  ],
  ['local header', 'fn outer():\n  @AliasFor{"identity"} fn other(n: Int) -> Int\n  ()'],
])('rejects %s on the alias header', (_reason, declaration) => {
  expect(reported(`fn identity(n: Int) -> Int: n\n${declaration}`).codes).toEqual([5916]);
});

it('warns once at a committed call or function value', () => {
  const main = `@Warn{"legacy"} fn original(n: Int) -> Int: n
@AliasFor{"original"} fn alternate(n: Int) -> Int
fn a() -> Int: alternate(2)
fn b() -> fn(Int) -> Int: alternate`;
  expect(reported(main).codes).toEqual([5146, 5915, 5915]);
});

it('keeps a source spelling out of the host start table', () => {
  const main = `fn identity(n: Int) -> Int: n
@AliasFor{"identity"} fn other(n: Int) -> Int
live async fn main() -> Int: other(3)`;
  expect(mainDefinition(main).starts.map(({ key }) => key)).toEqual([
    '/pkg/main.main()',
    '/pkg/main.identity(Int)',
  ]);
  expect(reported('fn orphan() -> Int').codes).toEqual([5917]);
});

it('diagnoses a call in its own annotation as a nonconstant expression', () => {
  expect(reported('@Warn{wrong()} fn wrong() -> String: "x"').codes).toEqual([5909]);
  expect(
    reported('struct Tag<T> { value: T }\n@Tag{3} fn tagged(): ()\nfn f(): tagged()').codes,
  ).toEqual([]);
});

it.each([
  ['fn real(n: Int) -> Int: n', '@Meta{fn n: old(n)} ', true],
  ['fn real(n: Int): old(n)', '', false],
])(
  'resolves alias dependencies consistently across query orders for %s',
  (signature, annotation, valid) => {
    const source = `struct Meta { f: fn(Int) -> Int }
${annotation}${signature}
@AliasFor{"real"} fn old(n: Int) -> Int
fn caller() -> Int: old(3)`;
    const answers = ['diagnostics', 'target', 'body'].map((first) => {
      const checker = checkProgram(stdProgramOf({ main: source }));
      const module = idOf('main');
      const [alias] = checker.topLevelFunctions(module, 'old');
      const [caller] = checker.topLevelFunctions(module, 'caller');
      if (!(alias && caller)) {
        throw new Error('Missing function in cyclic fixture');
      }
      if (first === 'target') {
        checker.functionAliasOf(alias);
      }
      if (first === 'body') {
        checker.bodyOf(caller);
      }
      const codes = checker.diagnosticsOf(module).map((d) => d.code);
      return { target: checker.functionAliasOf(alias)?.name.text, codes };
    });
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]).toEqual(answers[2]);
    const expected = valid
      ? { target: 'real', codes: [5146, 5146] }
      : { target: undefined, codes: expect.arrayContaining([5916]) };
    expect(answers[0]).toEqual(expected);
  },
);

it.each([
  ['ordinary function', 'real'],
  ['alias of the target', 'old'],
])('a bare marker and callback annotation do not affect lookup of an %s', (_, callee) => {
  const alias = callee === 'real' ? '' : '@AliasFor{"real"} fn old(n: Int) -> Int';
  const main = `struct Marker
struct Meta { f: fn(Int) -> Int }
@Marker @Meta{fn n: ${callee}(n)} fn real(n: Int) -> Int: n
${alias}
fn caller() -> Int: ${callee}(2)`;
  expect(reported(main).codes).toEqual(callee === 'old' ? [5146, 5146] : []);
});

it.each(['real', 'old'])(
  'resolves %s without computing the metadata decorating its implementation',
  (callee) => {
    const alias = callee === 'real' ? '' : '@AliasFor{"real"} fn old(n: Int) -> Int';
    const main = `struct Meta { f: fn(Int) -> Int }
const meta = Meta{fn n: ${callee}(n)}
@meta fn real(n: Int) -> Int: n
${alias}
fn caller() -> Int: ${callee}(2)`;
    // Each call spelling the alias is hinted to respell it (5146), nothing else.
    expect(reported(main).codes).toEqual(callee === 'old' ? [5146, 5146] : []);
  },
);

it('a trait requirement can carry metadata that calls the same requirement', () => {
  const main = `struct Meta { f: fn(any(Tagged)) -> Int }
const meta: Meta = Meta{fn x: x.read()}
trait Tagged { @meta fn read(self: Self) -> Int }
fn f() -> Int: 1`;
  expect(reported(main).codes).toEqual([]);
});

it.each([': Meta', ''])(
  'uses the type of constant metadata on an alias before its callback value (%s)',
  (type) => {
    const main = `struct Meta { f: fn(Int) -> Int }
const meta${type} = Meta{fn n: old(n)}
fn real(n: Int) -> Int: n
@meta @AliasFor{"real"} fn old(n: Int) -> Int
fn caller() -> Int: old(2)`;
    expect(reported(main).codes).toEqual([5146, 5146]);
  },
);
