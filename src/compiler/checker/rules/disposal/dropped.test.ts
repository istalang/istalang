/**
 * The rule of dropped variables (§16) over control flow: a use some path reaches from a `drop` is
 * reported once, through branches, short circuits, optional chains, `match` cases, loops and
 * comprehensions carrying a drop to their next pass, `break` and `continue`; assigning a `let`
 * again, a declaration run again and a branch that leaves first make it usable; a lambda uses what
 * it captures where it is made.
 */

import { describe, expect, it } from 'vitest';
import {
  reportedNothing,
  reportedOnce,
} from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { inFunction, reported } from '../../check.test-kit.ts';
import { checkerDiagnostics as reports } from '../../diagnostics/index.ts';

const lease = 'shared struct Lease\nfn dispose(self: Lease): ()\nfn size(self: Lease) -> Int: 1\n';

const lines = (...body: string[]) => body.join('\n');

describe('dropped variables', () => {
  it.each([
    [
      'assigned again',
      lines('let t = new Lease{}', 'drop t', 't = new Lease{}', 'const k = t.size()'),
    ],
    [
      'dropped on a path that returns',
      lines('const t = new Lease{}', 'if c:', '  drop t', '  return', 'const k = t.size()'),
    ],
    [
      'dropped in another branch',
      lines('const t = new Lease{}', 'if c:', '  drop t', 'else:', '  const k = t.size()'),
    ],
    ['declared again on each pass', lines('for i in 0..2:', '  const t = new Lease{}', '  drop t')],
    [
      'assigned again before the next pass',
      lines('let t = new Lease{}', 'while c:', '  drop t', '  t = new Lease{}'),
    ],
    [
      'captured before the drop',
      lines('const t = new Lease{}', 'const f = fn(): t.size()', 'drop t'),
    ],
    [
      'bound afresh by a condition on each pass',
      lines(
        'let r: Result<Lease, String> = Ok(new Lease{})',
        'while r is Ok(t):',
        '  drop t',
        '  r = Err("b")',
      ),
    ],
    [
      'bound afresh by a branch on each pass',
      lines(
        'const r: Result<Lease, String> = Ok(new Lease{})',
        'for i in 0..2:',
        '  if r is Ok(t):',
        '    drop t',
      ),
    ],
  ])('may be used when %s', (_case, body) => {
    expect(reported(lease + inFunction(body))).toEqual(reportedNothing);
  });

  it.each([
    ['in a later statement', lines('const t = new Lease{}', 'drop t', 'const k = t.size()')],
    ['dropped twice', lines('const t = new Lease{}', 'drop t', 'drop t')],
    [
      'dropped through parentheses',
      lines('const t = new Lease{}', 'drop (t)', 'const k = t.size()'),
    ],
    [
      'after a branch that may drop',
      lines('const t = new Lease{}', 'if c or n > 0:', '  drop t', 'const k = t.size()'),
    ],
    [
      'after a match case that drops',
      lines(
        'const t = new Lease{}',
        'match n:',
        '  case 0:',
        '    drop t',
        '  case _:',
        '    ()',
        'const k = t.size()',
      ),
    ],
    [
      'after a break carries it out',
      lines('const t = new Lease{}', 'while c:', '  drop t', '  break', 'const k = t.size()'),
    ],
    [
      'by a lambda made after',
      lines('const t = new Lease{}', 'drop t', 'const f = fn(): t.size()'),
    ],
    [
      "in a literal's field written after the one dropping it",
      lines('const t = new Lease{}', 'const p = Point{y: { drop t; 1 }, x: t.size()}'),
    ],
    [
      'when a `?.` before the assignment may skip it',
      lines(
        'let t = new Lease{}',
        'drop t',
        'const u: String? = none',
        'const k = u?.at({ t = new Lease{}; 0 })',
        'const j = t.size()',
      ),
    ],
  ])('may not be used %s', (_case, body) => {
    expect(reported(lease + inFunction(body))).toEqual(
      reportedOnce(reports.droppedVariableUsed.code, 't'),
    );
  });

  it.each([
    [
      'early in the next pass',
      lines('const t = new Lease{}', 'while c:', '  const k = t.size()', '  drop t'),
    ],
    [
      'at the top after a continue carries it there',
      lines(
        'let t = new Lease{}',
        'while c:',
        '  const k = t.size()',
        '  if n > 0:',
        '    drop t',
        '    continue',
        '  t = new Lease{}',
      ),
    ],
    [
      "early in a comprehension's next pass",
      lines(
        'const t = new Lease{}',
        'const k = [for i in 0..2: { const m = t.size(); drop t; m }]',
      ),
    ],
  ])('may not be used, nor dropped again, %s', (_case, body) => {
    const { codes, spanTexts } = reported(lease + inFunction(body));
    expect(codes).toEqual([reports.droppedVariableUsed.code, reports.droppedVariableUsed.code]);
    expect(spanTexts).toEqual(['t', 't']);
  });
});

describe("a deferred call's operands", () => {
  it.each([
    ['as written', 'fn(String)'],
    ['past a mistake in its call', 'fn(Int)'],
  ])('run where it stands, a drop in one reaching what follows, %s', (_case, taken) => {
    const text = lines(
      'fn later(cb: fn()): cb()',
      `fn f(v: ${taken}):`,
      '  const t = new Lease{}',
      '  later v({ drop t; "b" })',
      '  _ = t',
    );
    expect(reported(lease + text).codes).toContain(reports.droppedVariableUsed.code);
  });
});

describe('the rules over a whole body', () => {
  const dropping = '{ const t = new Lease{}; drop t; t.size() }';
  const unchanged = '{ let t = 1; t }';
  const bodies = (value: string) => [
    ['a function', `fn f() -> Int: ${value}`],
    ['a parameter default', `fn f(a: Int = ${value}) -> Int: a`],
    ['a field default', `struct S { a: Int = ${value} }`],
  ];

  it.each(bodies(dropping))('find a dropped variable used in %s', (_body, text) => {
    expect(reported(lease + text)).toEqual(reportedOnce(reports.droppedVariableUsed.code, 't'));
  });

  it.each(bodies(unchanged))('find a let never reassigned in %s', (_body, text) => {
    expect(reported(lease + text)).toEqual(reportedOnce(reports.letNeverReassigned.code, 't'));
  });
});
