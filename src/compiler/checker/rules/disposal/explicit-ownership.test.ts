/** A discard requires static evidence; early release is meaningful wherever a local might hold a disposable. */
import { expect, it } from 'vitest';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics as reports } from '../../diagnostics/index.ts';

it.each([
  'ista fn f(x: Future<Int, "ista">): _ = x',
  'ista fn f(x: Result<Future<Int, "ista">, String>): _ = x',
  'fn f<T is Disposable>(x: T): _ = x',
  'ista fn f(x: Future<Int, "ista">): { const n, _ = (1, x); n }',
  'ista fn f(x: Future<Int, "ista">): { let n = 0; n, _ = (1, x); n }',
])('refuses a disposable at its discard in %s', (source) => {
  expect(reported(source)).toEqual({ codes: [reports.unusedValue.code], spanTexts: ['_'] });
});

it.each([
  'fn f(x: Result<Int, String>): _ = x',
  'fn f(x: Instance<Result<Int, String>>): _ = x',
  'fn f<T>(x: T): { _ = x; drop x }',
  'fn f<T is Disposable>(x: T): drop x',
  'fn f(x: Holder<"simple">): drop x',
  'fn f(x: fn()): drop x',
  'ista fn f(xs: Array<Future<Int, "ista">>): for _ in xs: ()',
])('accepts %s', (source) => {
  expect(reported(source).codes).toEqual([]);
});

it.each([
  'fn f(x: Int): drop x',
  'fn f(x: inert fn()): drop x',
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
  'fn f<T is struct { lease: Lease }>(x: T): _ = x',
  'fn f<T is struct { pair: (Bool, Lease?) }>(x: T): _ = x',
  'fn f<T is struct { resource is Disposable }>(x: T): _ = x',
  'fn f<T is struct { item is Stringable } & struct { [_] is Disposable }>(x: T): _ = x',
  'fn f<T is struct { item is Stringable } & struct { [_]: Lease }>(x: T): _ = x',
  'fn f<T is struct { nested is struct { lease: Lease } }>(x: T["nested"]): _ = x',
  'trait HasRow { type Row is struct { inner is struct { lease is Disposable } } }\nfn f<T is HasRow>(x: T.Row): _ = x',
  'type Copy<S is struct> = { [K in keyof(S)]: S[K] }\nfn f<T is struct { lease: Lease }>(x: Copy<T>): _ = x',
  'fn f<T is struct { next: T?, resource: Lease }>(x: T): _ = x',
])('requires an owner for a disposable stored in a guaranteed field in %s', (source) => {
  expect(reported(`${lease}\n${source}`)).toEqual({
    codes: [reports.unusedValue.code],
    spanTexts: ['_'],
  });
});

it.each([
  'trait HasLease { lease: Lease }\nfn f<T is HasLease>(x: T): _ = x',
  'fn f<T is struct { count: Int }>(x: T): _ = x',
  'fn f<T is struct { count: Int, [_]: Lease }>(x: T): _ = x',
  'fn f<T is struct { [_]: Lease } & struct { count: Int }>(x: T): _ = x.count',
  'fn f<T is struct { [_]: Lease }>(x: T): _ = x',
  'fn f<T is struct { next: T? }>(x: T): _ = x',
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
    'fn give<T is struct { item is Stringable } & struct { [_]: Lease }>(x: T) -> Lease: x.item',
    'fn keep<T is Disposable>(x: T): drop x',
    'fn release<T is struct { item is Stringable } & struct { [_] is Disposable }>(x: T): keep(x.item)',
    'fn use(lease: Lease):',
    '  const item = give(struct{item: lease})',
    '  release(struct{item})',
  ].join('\n');
  expect(reported(source).codes).toEqual([]);
});

it('requires a bare stored Result to be handled while allowing an explicit discard', () => {
  const source = 'fn f<T is struct { result: Result<Int> }>(x: T): { _ = x; x; () }';
  expect(reported(source)).toEqual({ codes: [reports.unusedValue.code], spanTexts: ['x'] });
});
