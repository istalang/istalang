import { describe, expect, it } from 'vitest';
import { relatedReported, reported } from '../../check.test-kit.ts';
import { codes, demandsOf, none } from './copies.test-kit.ts';

// Code a disposal runs (proposal 25B, rule 6: a release judged as the call `dispose(x)`) may open
// state a read of it still holds; a transient is state every execution of its function shares.

const resources = `
shared struct Res { id: Int, log: Shared<Array<String>> }
fn dispose(self: Res): self->log->value.push("disposed")
struct Box { res: Res }
struct Plain { n: Int }
`;

/** Each demand `source` reports, as its span's text then its related spans' texts. */
function relatedOf(source: string): readonly (readonly string[])[] {
  const { codes: found, spanTexts } = reported(source);
  const related = relatedReported(source);
  return found.flatMap((code, index) =>
    code === codes.extra ? [[spanTexts[index] ?? '', ...(related[index] ?? [])]] : [],
  );
}

describe('a disposal running where a holder lets go', () => {
  it("at the function's exit, a local reaching a disposable outliving the result read of state", () => {
    expect(
      demandsOf(`${resources}fn f() -> Array<String>:
  const log = new Shared<Array<String>>{value: []}
  const b = Box{res: new Res{id: 1, log}}
  log->value`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['log->value'] });
  });

  it('at the exit, an `esc` parameter reaching a disposable, which the function owns', () => {
    expect(
      demandsOf(`${resources}fn f(esc r: Res, log: Shared<Array<String>>) -> Array<String>:
  log->value`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['log->value'] });
  });

  it('is no error with a clone of what the result reads', () => {
    expect(
      demandsOf(`${resources}fn f() -> Array<String>:
  const log = new Shared<Array<String>>{value: []}
  const b = Box{res: new Res{id: 1, log}}
  print(b.res->id)
  clone(log->value)`),
    ).toEqual(none);
  });

  it('at a write replacing a part reaching a disposable, while a read of state holds', () => {
    expect(
      demandsOf(`${resources}fn f() -> Int:
  const log = new Shared<Array<String>>{value: []}
  let b = Box{res: new Res{id: 1, log}}
  const seen = log->value
  b.res = new Res{id: 2, log}
  seen.length()`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['log->value'] });
  });

  it("at a block's end, releasing a variable reaching a disposable", () => {
    expect(
      demandsOf(`${resources}fn f(log: Shared<Array<String>>) -> Int:
  const seen = log->value
  if true:
    const r = new Res{id: 1, log}
    print(r->id)
  seen.length()`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['log->value'] });
  });

  it('is none where nothing let go reaches a disposable', () => {
    expect(
      demandsOf(`${resources}fn f(log: Shared<Array<String>>) -> Int:
  let b = [Plain{n: 1}]
  const seen = log->value
  b[0] = Plain{n: 2}
  seen.length()`),
    ).toEqual(none);
  });

  it('is none for a read of state into a variable with nothing after it but its own release', () => {
    expect(
      demandsOf(`${resources}fn f(into: Shared<Array<Res>>) -> Int:
  const taken = into->value
  taken.length()`),
    ).toEqual(none);
  });

  it('counts only holders alive as the disposal runs: a read made after it holds nothing there', () => {
    // `taken`, let go of at the end after `a`, may be its value's last holder by then: the rule
    // can't tell state still holds it, so `a` holds past a disposal it may run (conservative).
    expect(
      relatedOf(`${resources}fn f(other: Shared<Array<Res>>, into: Shared<Array<Res>>) -> Int:
  const a = other->value
  const taken = into->value
  a.length() + taken.length()`),
    ).toEqual([
      [
        'other->value',
        'const a = other->value\n  const taken = into->value\n  a.length() + taken.length()',
      ],
    ]);
  });

  it('is none for a new disposable a call keeps, which its keeper lets go of', () => {
    expect(
      demandsOf(`${resources}fn f(log: Shared<Array<String>>) -> Int:
  const seen = log->value
  let rs: Array<Res> = []
  rs.push(new Res{id: 1, log})
  seen.length() + rs.length()`),
    ).toEqual(none);
  });

  it('is none where a write replaces what a read of it still holds, disposing nothing', () => {
    expect(
      demandsOf(`${resources}fn f(into: Shared<Array<Res>>) -> Array<Res>:
  const taken = into->value
  into->value = []
  taken`),
    ).toEqual(none);
  });

  it('counts a value let go at the end while one declared after it disposes', () => {
    expect(
      demandsOf(`${resources}fn f(log: Shared<Array<String>>, into: Shared<Array<Res>>) -> Int:
  const taken = into->value
  const r = new Res{id: 1, log}
  taken.length() + r->id`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['into->value'] });
  });

  it('is none where a temporary is handed on whole: its new holder lets go of it', () => {
    expect(
      demandsOf(`${resources}fn f(log: Shared<Array<String>>, c: Bool) -> Res?:
  if c: new Res{id: 1, log} else: none`),
    ).toEqual(none);
  });
});

describe('a transient', () => {
  it('read while a recursive call changes it in place holds a value of its own', () => {
    expect(
      demandsOf(`fn f(depth: Int) -> (Array<Int>, Int):
  transient let xs: Array<Int> = [1]
  if depth == 0:
    xs.push(2)
    return ([], 0)
  (xs, f(depth - 1).1)`),
    ).toEqual({ codes: [codes.extra], spanTexts: ['xs'] });
  });

  it('is none where a generic value kept in a transient is passed to the recursive call that keeps it (a regression: 5231 at the call)', () => {
    // The smallest of test/corpus/closures/transients.ista, which states no error.
    expect(
      demandsOf(`fn f<T>(esc item: T, d: Int):
  transient let xs: Array<T> = []
  xs.push(item)
  if d > 0: f(item, d - 1)`),
    ).toEqual(none);
  });

  it('is none where the recursion changes it and the function reads it only after', () => {
    expect(
      demandsOf(`fn f(depth: Int) -> Int:
  transient let xs: Array<Int> = [1]
  if depth > 0: _ = f(depth - 1)
  xs.push(2)
  xs.length()`),
    ).toEqual(none);
  });
});
