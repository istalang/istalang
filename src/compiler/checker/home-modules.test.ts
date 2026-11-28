/** Calls, witnesses and imports discover the same declaration through its public module (§13.1). */
import { expect, it } from 'vitest';
import { reportedNothing, reportedOnce } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported, reportedAt } from './check.test-kit.ts';

it('rejects a local duplicate of an argument-home overload before any call', () => {
  expect(reported('fn trim(self: String) -> String: self')).toEqual(reportedOnce(5105, 'trim'));
});

it('checks re-exported overloads together even without a local function or a caller', () => {
  const files = { left: 'fn f(a: Int): a', right: 'fn g(b: Int): b' };
  const diagnostics = reported("export f from '/pkg/left'\nexport g as f from '/pkg/right'", files);
  expect(diagnostics.codes).toContain(5105);
});

it('makes literal receiver calls, witnessed methods and prelude callbacks available', () => {
  expect(
    reported(`trait Sized { fn length(self: Self) -> Int }
fn sizeOf<T is Sized>(x: T) -> Int: x.length()
fn run(xs: Array<String>) -> Bool:
  xs.map(length)[0] == 3 and " x ".trim() == "x" and sizeOf("x") == 1 and sqrt(4) == 2.0`),
  ).toEqual(reportedNothing);
});

it('leaves a bare new function out of scope', () => {
  expect(reported('fn f() -> fn(String) -> String: trim')).toEqual(reportedOnce(4000, 'trim'));
});

it('keeps a qualified call and a qualified callback within the namespace', () => {
  const result = reported(`import * as strings from '/std/strings'
fn notString(xs: Array<Int>): strings.length(xs)
fn notArray() -> fn(Array<Int>) -> Int: strings.length`);
  expect(result.codes).toHaveLength(2);
});

it('checks an unrelated extern struct as nominal and built-in aliases as primitives', () => {
  expect(
    reported(`import String as Text from '/std/strings'
extern struct Other
fn same(x: Text) -> String: x
fn only(x: Other) -> String: x`),
  ).toEqual(reportedOnce(5001, 'x'));
});

it('lets a function body call or multiply an ordinary name spelled export', () => {
  expect(
    reported('fn export(x: Int): x\nfn twice(export: Int): export * 2\nfn callExport(): export(3)'),
  ).toEqual(reportedNothing);
});

it('resolves a renamed import to its own overloads in both call forms', () => {
  const result = reported(`import length as measure from '/std/strings'
fn wrong(xs: Array<Int>): measure(xs)
fn alsoWrong(xs: Array<Int>): xs.measure()`);
  expect(result.codes).toHaveLength(2);
});

it('joins the prelude by the public name of a re-export imported under its own spelling', () => {
  expect(
    reported(
      `import length from '/pkg/api'
fn size(xs: Array<Int>): length(xs)`,
      {
        api: "export count as length from '/pkg/books'",
        books: 'struct Book\nfn count(self: Book): 1',
      },
    ),
  ).toEqual(reportedNothing);
});

it('reports indistinguishable overloads forwarded around a cycle even if the cycle holds no declarations', () => {
  const cyclic = {
    a: "export * from '/pkg/b'\nexport * from '/pkg/left'",
    b: "export * from '/pkg/a'\nexport * from '/pkg/right'",
    left: 'fn pick(n: Int): n',
    right: 'fn pick(n: Int): n',
  };
  expect(reportedAt('a', cyclic).codes).toContain(5105);
  expect(reportedAt('b', cyclic).codes).toContain(5105);
  const local = {
    a: "export * from '/pkg/b'\nfn pick(n: Int): n",
    b: "export * from '/pkg/a'\nfn pick(n: Int): n",
  };
  expect(reportedAt('a', local).codes).toContain(5105);
});

it('uses an expected function signature to choose only among ordinary visible declarations', () => {
  expect(
    reported('fn trim(n: Int): n\nfn probe() -> fn(String) -> String: trim').codes,
  ).not.toEqual([]);
});

it('checks the overloads a named import first joins with the prelude, while a namespace stays qualified', () => {
  const sources = {
    facade: "export fail as panic from '/pkg/lib'",
    lib: 'fn fail(text: String): text',
  };
  expect(reported("import panic from '/pkg/facade'", sources)).toEqual(reportedOnce(5105, 'panic'));
  expect(
    reported('import * as f from \'/pkg/facade\'\nfn message(): f.panic("ok")', sources),
  ).toEqual(reportedNothing);
});

it('locates a conflict at a contributing re-export and leaves a facade forwarding one group quiet', () => {
  const files = {
    outer: "export * from '/pkg/api'",
    api: "export one as pick from '/pkg/left'\nexport two as pick from '/pkg/right'\nexport good as pick from '/pkg/third'",
    left: 'fn one(n: Int): n',
    right: 'fn two(n: Int): n',
    third: 'fn good(s: String): s',
  };
  expect(reportedAt('api', files)).toEqual(reportedOnce(5105, 'two as pick'));
  expect(reportedAt('outer', files)).toEqual(reportedNothing);
});

it.each(['format', 'graphemes', 'utf16Length'])(
  'takes the receiver of strings.%s by position',
  (method) => {
    const source = `import * as strings from '/std/strings'\nfn f(): strings.${method}(self: "abc")`;
    expect(reported(source)).toEqual(reportedOnce(5118, 'self'));
  },
);
