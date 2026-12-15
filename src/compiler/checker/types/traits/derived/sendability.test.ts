/**
 * Sendability's three levels (§6.4): what a closure is inferred to be from its captures, and what
 * the refusal of a capture beyond an expected level says. Where each level fits, what it refuses to
 * capture and what meets `Inert` (§7.4) are conformance tests
 * in test/conformance/06-functions/04-function-types-and-closures/ and
 * test/conformance/07-variables-and-references/04-sendable-and-inert-types/.
 */

import { describe, expect, it } from 'vitest';
import { lines } from '../../../../parser/parse.test-kit.ts';
import { checkedMain } from '../../../lookup/lookup.test-kit.ts';
import { typeText } from '../../text/type-text.ts';

const declarations = lines(
  'shared struct Emitter:',
  '  listeners: Array<inert fn(Int) -> Unit> = []',
  'shared struct Model:',
  '  emitter: Emitter = new Emitter{}',
  '  count: Int = 0',
  'shared struct Lease:',
  '  n: Int = 0',
  'fn dispose(self: Lease): ()',
  'fn addOne(n: Int) -> Int: n + 1',
  'fn deferOf<S: Captures>(esc f: Fn<(), Int, Never, S>) -> Fn<(), Int, Never, S>: f',
  'fn readCount(m: Model) -> Int: m->count',
  'fn readLease(l: Lease) -> Int: l->n',
  'fn takeInert(f: inert fn(Int) -> Int) -> Int: f(1)',
  'ista fn takeInertIsta(f: inert ista fn(Int) -> Int) -> Int: f(1)',
  'fn takeSendable(f: sendable fn(Int) -> Int) -> Int: f(1)',
  'fn keep(value: any(Inert)): ()',
  'struct Env<T: Inert> { value: T }',
);

/** `body`, lines of the body of `fn main` of `signature`, after the declarations. */
function inMain(body: readonly string[], signature = '()', prefix = ''): string {
  return [declarations, `${prefix}fn main${signature}:`, ...body.map((line) => `  ${line}`)].join(
    '\n',
  );
}

/** The type `bump`, a local function `body` declares, is inferred to have. */
function bumpType(body: readonly string[], signature = '()', prefix = ''): string {
  const { checker, module, named } = checkedMain(inMain(body, signature, prefix));
  const [denotation] = checker.lookup.denotationsOf(module, named('bump'));
  return denotation?.type === undefined ? 'none' : typeText(denotation.type);
}

describe("a closure's sendability, inferred from its captures", () => {
  it.each([
    ['capturing nothing', [], 'sendable fn(Int) -> Int'],
    ['capturing a sendable constant', ['const k = 2'], 'sendable fn(Int) -> Int'],
    ['capturing a handle with no dispose', ['const m = new Model{}'], 'inert fn(Int) -> Int'],
    ['capturing a `let` of an inert type', ['let k = 2', 'k = 3'], 'inert fn(Int) -> Int'],
    ['capturing a disposable', ['const l = new Lease{}'], 'fn(Int) -> Int'],
  ])('is the least its captures allow, %s', (_title, declared, expected) => {
    const used = { 'const k = 2': 'k', 'let k = 2': 'k', 'const m = new Model{}': 'm->count' };
    const capture =
      declared.length === 0 ? '0' : (used[declared[0] as keyof typeof used] ?? 'l->n');
    expect(bumpType([...declared, `fn bump(n: Int) -> Int: n + ${capture}`])).toBe(expected);
  });

  it('is sendable for a function named as a value', () => {
    expect(bumpType(['const bump = addOne'])).toBe('sendable fn(Int) -> Int');
  });

  it.each([
    ['a Future', '(f: Future<Int, Ista>)', 'n + { const retained = f; 0 }', 'ista '],
    ['a plain function', '(g: fn(Int) -> Int)', 'g(n)', ''],
    ['a value of an unconstrained type parameter', '<T>(t: T)', 'n + size(t)', ''],
  ])('is plain capturing %s', (_title, signature, gives, prefix) => {
    const body = ['fn size<T>(t: T) -> Int: 1', `${prefix}fn bump(n: Int) -> Int: ${gives}`];
    expect(bumpType(body, signature, prefix)).toBe(`${prefix}fn(Int) -> Int`);
  });

  it.each([
    ['sendable arguments', [], 'addOne(1)', 'sendable fn() -> Int'],
    ['an inert handle', ['const m = new Model{}'], 'readCount(m)', 'inert fn() -> Int'],
    ['a disposable', ['const l = new Lease{}'], 'readLease(l)', 'fn() -> Int'],
  ])("is a short form's, by what it captures (%s)", (_title, declared, call, expected) => {
    expect(bumpType([...declared, `const bump = deferOf ${call}`])).toBe(expected);
  });

  it('keeps a sendability variable through a wrapper, joined with what its other captures tether', () => {
    expect(
      bumpType(
        ['fn bump(n: Int) -> Int: f(n) + m->count'],
        '<S: Captures>(f: Fn<(Int,), Int, Never, S>, m: Model)',
      ),
    ).toBe('Fn<(Int,), Int, Never, S | Tethered>');
  });
});

describe('a closure where an inert function is taken', () => {
  it("names each non-inert capture's type in its message", () => {
    const text = lines(
      declarations,
      'fn size<T>(t: T) -> Int: 1',
      'ista fn main<T>(f: Future<Int, Ista>, g: fn(Int) -> Int, t: T):',
      '  _ = takeInertIsta(fn(n): { const retained = f; g(n) + size(t) })',
    );
    const { checker, module } = checkedMain(text);
    expect(checker.diagnosticsOf(module).map(({ message }) => message)).toEqual([
      expect.stringContaining('Future<Int, Ista>'),
      expect.stringContaining('fn(Int) -> Int'),
      expect.stringContaining("T isn't"),
    ]);
  });

  it('names the sendability taken in its message', () => {
    const { checker, module } = checkedMain(
      inMain(['const l = new Lease{}', '_ = takeInert(fn(n): n + l->n)']),
    );
    expect(checker.diagnosticsOf(module).map(({ message }) => message)).toEqual([
      expect.stringContaining('is inert, so what it captures must be inert'),
    ]);
  });
});
