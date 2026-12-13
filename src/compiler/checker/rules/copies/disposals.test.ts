import { describe, expect, it } from 'vitest';
import { codes, demandsOf, none } from './copies.test-kit.ts';

// Code a disposal runs (proposal 25B, rule 6: a release judged as the call `dispose(x)`) may open
// state a read of it still holds; a transient is state every execution of its function shares.

const resources = `
shared struct Res { id: Int, log: Shared<Array<String>> }
fn dispose(self: Res): self->log->value.push("disposed")
struct Box { res: Res }
struct Plain { n: Int }
`;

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
});
