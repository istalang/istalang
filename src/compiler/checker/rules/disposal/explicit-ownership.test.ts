/** A discard requires static evidence; early release is meaningful wherever a local might hold a disposable. */
import { expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics as reports } from '../../diagnostics/index.ts';

it.each([
  'ista fn f(x: Future<Int, Ista>): _ = x',
  'ista fn f(x: Result<Future<Int, Ista>, String>): _ = x',
  'fn f<T: Disposable>(x: T): _ = x',
  'ista fn f(x: Future<Int, Ista>): { const n, _ = (1, x); n }',
  'ista fn f(x: Future<Int, Ista>): { let n = 0; n, _ = (1, x); n }',
])('refuses a disposable at its discard in %s', (source) => {
  expect(reported(source)).toEqual({ codes: [reports.unusedValue.code], spanTexts: ['_'] });
});

it.each([
  'fn f(x: Result<Int, String>): _ = x',
  'fn f(x: Instance<Result<Int, String>>): _ = x',
  'fn f<T>(esc x: T): { _ = x; drop x }',
  'fn f<T: Disposable>(mut x: T): drop x',
  'struct Held { holder: Holder<Never> }\nfn f(esc x: Held): drop x',
  'fn f(esc x: fn()): drop x',
  'ista fn f(xs: Array<Future<Int, Ista>>): for _ in xs: ()',
])('accepts %s', (source) => {
  expect(reported(source).codes).toEqual([]);
});

it.each([
  'fn f(esc x: Array<Int>): drop x',
  'fn f(x: Holder<Never>): drop x',
  'fn f(esc x: inert fn()): drop x',
  'fn f<T>(x: &T): drop x',
  'fn f(x: fn()):\n  fn inner(): drop x\n  inner()',
])('requires an owned variable that can reach a disposable in %s', (source) => {
  expect(reported(source)).toEqual({ codes: [reports.notDroppable.code], spanTexts: ['x'] });
});

it('keeps a bare Result must-use and refuses drop on an expression', () => {
  expect(reported('fn f(x: Result<Int, String>): { x; () }').codes).toEqual([
    reports.unusedValue.code,
  ]);
  expect(reported('fn f(): drop onExit(fn(): ())').codes).toEqual([reports.dropNeedsVariable.code]);
});

const lease =
  'shared struct Lease\nfn dispose(self: Lease): ()\nfn toString(self: Lease) -> String: "lease"';

it.each([
  'fn f<T: { lease: Lease }>(x: T): _ = x',
  'fn f<T: { pair: (Bool, Lease?) }>(x: T): _ = x',
  'fn f<T: { resource: Disposable }>(x: T): _ = x',
  'fn f<T: { item: Stringable } & { [_]: Disposable }>(x: T): _ = x',
  'fn f<T: { item: Stringable } & { [_]: Lease }>(x: T): _ = x',
  'fn f<T: { nested: { lease: Lease } }>(x: T["nested"]): _ = x',
  'trait HasRow { type Row: { inner: { lease: Disposable } } }\nfn f<T: HasRow>(x: T.Row): _ = x',
  'type Copy<S: {}> = { [K in keyof(S)]: S[K] }\nfn f<T: { lease: Lease }>(x: Copy<T>): _ = x',
  'fn f<T: { next: T?, resource: Lease }>(x: T): _ = x',
])('requires an owner for a disposable stored in a guaranteed field in %s', (source) => {
  expect(reported(`${lease}\n${source}`)).toEqual({
    codes: [reports.unusedValue.code],
    spanTexts: ['_'],
  });
});

it.each([
  'trait HasLease { lease: Lease }\nfn f<T: HasLease>(x: T): _ = x',
  'fn f<T: { count: Int }>(x: T): _ = x',
  'fn f<T: { count: Int, [_]: Lease }>(x: T): _ = x',
  'fn f<T: { count: Int, [_]: Lease }>(x: T): _ = x.count',
  'fn f<T: { [_]: Lease }>(x: T): _ = x',
  'fn f<T: { next: T? }>(x: T): _ = x',
])('discards a value with no guaranteed disposable storage in %s', (source) => {
  expect(reported(`${lease}\n${source}`).codes).toEqual([]);
});

it('checks bare and explicit discards after inferring the element type', () => {
  const source = [
    lease,
    'fn f():',
    '  let xs = []',
    '  xs.push(new Lease{})',
    '  xs',
    '  _ = xs',
    '  ()',
  ].join('\n');
  expect(reported(source)).toEqual({
    codes: [reports.unusedValue.code, reports.unusedValue.code],
    spanTexts: ['xs', '_'],
  });
});

it('reads the type and traits a separate wildcard bound guarantees for a named field', () => {
  const source = [
    lease,
    'fn give<T: { item: Stringable } & { [_]: Lease }>(x: T) -> Lease: x.item',
    'fn keep<T: Disposable>(esc x: T): drop x',
    'fn release<T: { item: Stringable } & { [_]: Disposable }>(x: T): keep(x.item)',
    'fn use(lease: Lease):',
    '  const item = give(struct{item: lease})',
    '  release(struct{item})',
  ].join('\n');
  expect(reported(source).codes).toEqual([]);
});

it('requires a bare stored Result to be handled while allowing an explicit discard', () => {
  const source = 'fn f<T: { result: Result<Int> }>(x: T): { _ = x; x; () }';
  expect(reported(source)).toEqual({ codes: [reports.unusedValue.code], spanTexts: ['x'] });
});
