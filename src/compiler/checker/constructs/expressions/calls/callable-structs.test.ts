/** Calling a struct uses the same overload as its explicit operator, while the written name still denotes the value. */
import { expect, it } from 'vitest';
import { startToEnd, testRuntime } from '../../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../../compile.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';

const lib = `struct Scale { factor: Int }
fn op_call<T>(self: Scale, value: T) -> T: value
fn op_call(self: Scale, n: Int, extra: Int = 1) -> Int: self.factor * n + extra
fn Scale.from(n: Int) -> Scale: Scale{n + 1}
struct Box { scale: Scale }
fn get viaGetter(self: Box) -> Scale: self.scale`;

it('resolves named, defaulted, generic, optional and short forms of imported structs', async () => {
  const source = `import Scale, Box from '/pkg/lib'
fn apply(f: fn() -> String) -> String: f()
fn optional(s: Scale?) -> Int?: s?.(n: 4)
fn optionalBox(b: Box?) -> Int?: b?.scale(n: 3)
live async fn main() -> Bool:
  const s = Scale{2}
  const b = Box{scale: s}
  s(n: 3) == 7 and b.scale(n: 4, extra: 2) == 10 and b.viaGetter(n: 3) == 7 and (apply s<String>("value")) == "value" and optionalBox(b) == 7 and optionalBox(none) == none and optional(none) == none and optional(s) == 9 and Scale(3)(n: 2) == 9`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source, { lib }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('evaluates a callable receiver once before its arguments and updates a referenced receiver', async () => {
  const source = `struct State { n: Int }
fn op_call(self: &State, n: Int): self.n = n
struct Adder { n: Int }
fn op_call(self: Adder, n: Int) -> Int: self.n + n
fn receiver(xs: &Array<Int>) -> Adder: { xs.push(1); Adder{1} }
fn argument(xs: &Array<Int>) -> Int: { xs.push(2); 2 }
live async fn main() -> Bool:
  let xs: Array<Int> = []
  let state = State{0}
  state(receiver(&xs)(argument(&xs)))
  state.n == 3 and xs == [1, 2]`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('a callable struct retains its own type and a type name still calls from', () => {
  expect(
    reported("import Scale from '/pkg/lib'\nfn f(s: Scale) -> fn(Int) -> Int: s", { lib }).codes,
  ).toEqual([5001]);
  expect(
    reported("import Scale from '/pkg/lib'\nfn f() -> Scale: Scale(2)", { lib }).codes,
  ).toEqual([]);
});

it('an anonymous struct needs a visible overload and a refined value can use its struct guarantee', async () => {
  const library = `struct Box { value: Int }
fn op_call(self: Box) -> Int: self.value
fn op_call(self: { value: Int }, offset: Int) -> Int: self.value + offset
fn op_call(self: { value: Int }, b: Box) -> Int: self.value + b.value`;
  const main = `import Box, op_call from '/pkg/lib'
fn copied(b: Box) -> {value: Int}: b
fn refined<T>(x: T & Box) -> Int: x()
live async fn main() -> Bool:
  const b = Box{3}
  copied(b)(2) == 5 and refined<Box>(b) == 3`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { lib: library }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
  expect(
    reported("import Box from '/pkg/lib'\nfn use(value: { value: Int }, b: Box) -> Int: value(b)", {
      lib: library,
    }).codes,
  ).toEqual([]);
  expect(
    reported("import Box from '/pkg/lib'\nfn use(value: { value: Int }): value(2)", {
      lib: library,
    }).codes,
  ).toEqual([5506]);
  expect(
    reported("import op_call from '/pkg/lib'\nfn use<T>(value: T): value(2)", { lib: library })
      .codes,
  ).toEqual([5506]);
});

it('requires parentheses to select a callable field beside a method taking any receiver', () => {
  const source = `struct Call { n: Int }
fn op_call(self: Call, x: Int) -> Int: self.n + x
struct Row { apply: Call }
fn apply<T>(self: T, x: Int) -> Int: x`;
  expect(reported(`${source}\nfn f(r: Row): r.apply(3)`).codes).toEqual([5505]);
  expect(reported(`${source}\nfn f(r: Row): (r.apply)(3)`).codes).toEqual([]);
});

it('calls a generic value proved to be a struct by its bound', async () => {
  const main = `struct Box { n: Int }
fn op_call<T is struct { n: Int }>(value: T) -> Int: value.n
fn use<T is struct { n: Int }>(x: T) -> Int: x()
fn op_call<T is struct>(value: T, n: Int) -> Int: n
fn remainder<T is struct { n: Int }>(x: T) -> Int:
  const struct{n, ...rest} = x
  rest(n)
live async fn main() -> Bool: use(Box{5}) == 5 and remainder(Box{7}) == 7`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('refuses a reference receiver through an optional chain', () => {
  const source = `struct Counter { n: Int }
fn op_call(self: &Counter): self.n += 1
fn use(counter: Counter?): counter?.()`;
  expect(reported(source).codes).toEqual([5210]);
});

it.each(['self: Box<T>', 'Box<T>{item} as self', 'box: Box<T>'])(
  'infers the same type arguments through every spelling of %s',
  (first) => {
    const library = `struct Box<T> { item: T }
fn op_call<T>(${first}, extra: T) -> T: extra`;
    const method = first === 'box: Box<T>' ? [] : ['box.op_call(ARG)'];
    for (const call of ['box(ARG)', 'op_call(box, ARG)', 'lib.op_call(box, ARG)', ...method]) {
      const head = `import Box, op_call from '/pkg/lib'\nimport * as lib from '/pkg/lib'\nfn use(box: Box<Int>) -> Int?: `;
      expect(reported(head + call.replace('ARG', '1'), { lib: library }).codes).toEqual([]);
      expect(reported(head + call.replace('ARG', 'none'), { lib: library }).codes).toEqual(
        first === 'box: Box<T>' ? [] : [5001],
      );
    }
  },
);

it.each(['xs.includes', 'includes'])('matches an open receiver only once for %s', (spelling) => {
  const call = spelling === 'includes' ? 'includes(xs, "a")' : 'xs.includes("a")';
  const prefix = `fn f():\n  let xs = []\n  _ = ${call}\n  xs.push`;
  expect(reported(`${prefix}("b")`).codes).toEqual([]);
  expect(reported(`${prefix}(1)`).codes).toEqual([5310]);
});

it('passes a by-reference ordinary first formal as the place before the parentheses', () => {
  const library = `struct Box<T> { item: T }
fn op_call<T>(box: &Box<T>, item: T): box.item = item`;
  const head = "import Box, op_call from '/pkg/lib'\nfn use(box: &Box<Int>):\n  ";
  for (const call of ['box(2)', 'op_call(&box, 2)']) {
    expect(reported(head + call, { lib: library }).codes).toEqual([]);
  }
  for (const call of ['box(none)', 'op_call(&box, none)']) {
    expect(reported(head + call, { lib: library }).codes).toEqual([5100]);
  }
  expect(reported(`${head}op_call(box, 2)`, { lib: library }).codes).toEqual([5215]);
});
