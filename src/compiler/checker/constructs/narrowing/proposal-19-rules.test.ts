/**
 * Proposal 19's rules the behaviour table doesn't spell out: variant facts' reach, what narrows
 * and what never does, loops, lambdas, writes through a narrowed `let`, and the warnings a test
 * narrowing decides.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { decidedWordingsOf } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import {
  codesButUnassigned,
  decidedCondition,
  decision,
  fn,
  gives,
  heldNoValue,
  operatorTypes,
  typeMismatch,
} from './narrowing.test-kit.ts';

const {
  redundantOptional: { code: redundantOptional },
} = checkerDiagnostics;

describe('proposal 19 rules beyond the table', () => {
  it('the `else:` hint is textual: the warning says to write else:', () => {
    const f = [
      'type Status = "draft" | "sent"',
      'fn pr(s: String): none',
      'fn f(s: Status):',
      '  if s is "draft": pr("D")',
      '  elif s is "sent": pr("S")',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': f }), 'main.ista');
    expect(decidedWordingsOf(diagnostics).filter((each) => each !== undefined)).toEqual([
      'elseInstead',
    ]);
  });

  it('after if d is not Approved, a match needs no `case Approved` and one is unreachable', () => {
    const f = `${decision}${fn(
      'd: Decision',
      'Int',
      'if d is Approved: return 0',
      'match d:',
      '  case Rejected(...): 1',
      '  case Pending(...): 2',
    )}`;
    expect(codesButUnassigned(f)).toEqual([]);
    const withCase = `${decision}${fn(
      'd: Decision',
      'Int',
      'if d is Approved: return 0',
      'match d:',
      '  case Approved: 9',
      '  case Rejected(...): 1',
      '  case Pending(...): 2',
    )}`;
    expect(codesButUnassigned(withCase)).toEqual([heldNoValue]);
  });

  it('variant fact: `x is Rejected(...)` reads the field; the name keeps the enum type', async () => {
    const f = `${decision}${fn(
      'd: Decision',
      'String',
      'if d is Rejected(...): return d.by',
      '"-"',
    )}`;
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('f(Rejected("a", "b")) + f(Approved)', f)).toBe('a-');
  });

  it('variant fact: a copy carries it; a failed test of the only other tags proves it', async () => {
    const copy = `${decision}${fn(
      'd: Decision',
      'String',
      'if d is Rejected(...):',
      '  const e = d',
      '  return e.reason',
      '"-"',
    )}`;
    expect(codesButUnassigned(copy)).toEqual([]);
    const only = `${decision}${fn(
      'd: Decision',
      'String',
      'if d is Approved or d is Pending(...): return "-"',
      'd.by',
    )}`;
    expect(codesButUnassigned(only)).toEqual([]);
    expect(await gives('f(Rejected("a", "b")) + f(Approved)', only)).toBe('a-');
  });

  it('variant fact: alternatives sharing a field of one type read it', async () => {
    const f = [
      'enum E:',
      '  One(n: Int)',
      '  Two(n: Int, m: Int)',
      '  Three',
      fn('d: E', 'Int', 'match d:', '  case One(...) | Two(...): d.n', '  case Three: 0'),
    ].join('\n');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(One(3))}${f(Two(4, 5))}${f(Three)}`', f)).toBe('340');
  });

  it('variant fact: a sub-pattern on a stable path proves it', () => {
    const f = [
      decision,
      'struct Has { d: Decision }',
      fn('w: Has', 'String', 'if w is Has{d is Rejected(...)}: return w.d.by', '"-"'),
    ].join('\n');
    expect(codesButUnassigned(f)).toEqual([]);
  });

  it('variant fields are read-only', () => {
    const f = `${decision}${fn(
      'd: Decision',
      'Int',
      'if d is Rejected(...):',
      '  d.by = "x"',
      '0',
    )}`;
    expect(codesButUnassigned(f)).not.toEqual([]);
  });

  it('`?.` and `x?` on a non-optional warn; `!` on a present value warns once', () => {
    expect(codesButUnassigned(fn('x: Int', 'Int?', 'x?.toString()', '0'))).toContain(
      redundantOptional,
    );
    expect(codesButUnassigned(fn('x: Int', 'Int', 'x!'))).toEqual([redundantOptional]);
  });

  it('a tuple position and a stored field narrow as names do; a getter and an index do not', async () => {
    const f = fn('t: (Int?, Int)', 'Int', 'if t.0 != none: t.0 + 1 else: 0');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f((1, 2))}`', f)).toBe('2');
    expect(
      codesButUnassigned(fn('xs: Array<Int?>', 'Int', 'if xs[0] != none: xs[0] + 1 else: 0')),
    ).toContain(operatorTypes);
  });

  it('a narrowed type flows into inference: [x] is an Array<Int>, so push(none) fails', () => {
    const f = fn('x: Int?', 'Int', 'if x != none:', '  let xs = [x]', '  xs.push(none)', '0');
    expect(codesButUnassigned(f)).not.toEqual([]);
  });

  it('a `let` loop forgets what its body assigns, at its start', () => {
    const f = fn(
      'n: Int',
      'Int',
      'let x: Int? = 1',
      'for i in 0..n:',
      '  const y = x + 1',
      '  x = none',
      '0',
    );
    expect(codesButUnassigned(f)).toContain(operatorTypes);
  });

  it('a declaration starts narrowed and its annotation stays the bound', async () => {
    expect(
      codesButUnassigned(fn('', 'Int', 'let x: Int? = 5', 'x = none', '(x ?? 0) + 0')),
    ).toEqual([]);
    expect(codesButUnassigned(fn('', 'Int', 'let x: Int? = 5', 'x = "s"', '0'))).not.toEqual([]);
    expect(await gives('`${f()}`', fn('', 'Int', 'let x: Int? = 5', 'x + 1'))).toBe('6');
  });

  it('an un-annotated `let y = x` starts at x’s literal type and declares its base', () => {
    expect(codesButUnassigned(fn('x: 1', '1', 'let y = x', 'y'))).toEqual([]);
    expect(codesButUnassigned(fn('x: 1', 'Int', 'let y = x', 'y = 2', 'y'))).toEqual([]);
    // An assignment widens, by §11.3's own rule: the same value read after `y = x` is an `Int`.
    expect(codesButUnassigned(fn('x: 1', '1', 'let y = x', 'y = x', 'y'))).toEqual([typeMismatch]);
  });

  it('an un-annotated `let` keeps a sendable initializer sendable; an assignment widens', () => {
    const run = 'fn run(f: sendable fn(Int) -> Int) -> Int: f(1)\n';
    const lambda = 'fn(n: Int) -> Int: n + 1';
    expect(codesButUnassigned(run + fn('', 'Int', `let g = ${lambda}`, 'run(g)'))).toEqual([]);
    const reassigned = fn('', 'Int', `let g = ${lambda}`, `g = ${lambda}`, 'run(g)');
    expect(codesButUnassigned(run + reassigned)).toEqual([typeMismatch]);
  });

  it('writing through a narrowed let acts on the present value', async () => {
    const decls = [
      'struct Box { v: Int }',
      'fn grow(self: &Box): self.v += 1',
      'fn take(b: &Box): b.v += 10',
      'fn pick(n: Int) -> Box?: Box{v: n}',
    ].join('\n');
    const f = `${decls}\n${fn(
      'n: Int',
      'Int',
      'let b: Box? = pick(n)',
      'if b != none:',
      '  b.v = 2',
      '  b.grow()',
      '  take(&b)',
      '  return b.v',
      '0',
    )}`;
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(1)}`', f)).toBe('13');
  });

  it('a while true loop is left by its breaks: their facts hold after it', async () => {
    const f = fn('x: Int?', 'Int', 'while true:', '  if x != none: break', '  return 0', 'x + 1');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f(3)} ${f(none)}`', f)).toBe('4 0');
  });

  it('a case guard narrows its body; a match subject narrows inside each case', async () => {
    const guard = fn('x: Int?', 'Int', 'match 1:', '  case _ if x != none: x + 1', '  case _: 0');
    expect(codesButUnassigned(guard)).toEqual([]);
    expect(await gives('`${f(1)} ${f(none)}`', guard)).toBe('2 0');
    const subject = fn('x: Int?', 'Int', 'match x:', '  case None: 0', '  case _: x + 1');
    expect(codesButUnassigned(subject)).toEqual([]);
    expect(await gives('`${f(1)} ${f(none)}`', subject)).toBe('2 0');
  });

  it('a comprehension filter narrows its produced expression', async () => {
    const f = fn('xs: Array<Int?>', 'Array<String>', '[for x in xs if x != none: `${x + 1}`]');
    expect(codesButUnassigned(f)).toEqual([]);
    expect(await gives('`${f([1, none, 3]).join(",")}`', f)).toBe('2,4');
  });

  it('a lambda sees facts of where it is written, but not of a captured let assigned later', () => {
    const seen = fn(
      'x: Int?',
      'Int',
      'if x != none:',
      '  const g = fn() -> Int: x + 1',
      '  return g()',
      '0',
    );
    expect(codesButUnassigned(seen)).toEqual([]);
    const later = fn(
      'x0: Int?',
      'Int',
      'let x = x0',
      'if x != none:',
      '  const g = fn() -> Int: x + 1',
      '  x = none',
      '  return g()',
      '0',
    );
    expect(codesButUnassigned(later)).toContain(operatorTypes);
  });

  it('a test narrowing is decided as a constant is: `x is Int` on an Int is always true', () => {
    expect(codesButUnassigned(fn('x: Int', 'Bool', 'x is Int'))).toEqual([decidedCondition]);
  });

  it('an overload is chosen by the narrowed type', async () => {
    const decls = 'fn pick(n: Int) -> String: "i"\nfn pick(n: Int?) -> String: "o"';
    const f = `${decls}\n${fn('x: Int?', 'String', 'if x != none: pick(x) else: pick(x)')}`;
    expect(await gives('f(1) + f(none)', f)).toBe('io');
  });
});
