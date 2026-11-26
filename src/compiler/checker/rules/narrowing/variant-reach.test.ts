/**
 * How far variant facts reach (proposal 19, Rule 3): a fact travels as a type fact does, carried by a
 * copy, taught by a constructor assigned or declared, proved of a stable path a payload sub-pattern
 * tests; the variants a value's tests left read a field they share with one type, through the
 * variant it holds; and a pattern's type arguments on a subject narrowed out of its declared union
 * are judged on that union.
 */

import { describe, expect, it } from 'vitest';
import {
  codes,
  decision,
  decisionReported,
  gives,
  heldNoValue,
  readOnlyPart,
  unknownField,
} from './narrowing.test-kit.ts';

/** The codes `body`, the lines of a function taking `d: Decision` and giving a `String`, reports. */
const reportedBy = (...body: readonly string[]) => decisionReported('d: Decision', ...body);

describe('a variant fact travels as a type fact does', () => {
  it.each([
    ['carried by a const copy', 'if d is Rejected(...):', '  const e = d', '  return e.by', '"-"'],
    [
      'carried by a let copy',
      'if d is Rejected(...):',
      '  let e = d',
      '  e = d',
      '  return e.by',
      '"-"',
    ],
    [
      'taught by an assigned constructor',
      'let e = d',
      'e = Rejected(by: "z", reason: "r")',
      'e.by',
    ],
    [
      'taught by a declared constructor',
      'const e: Decision = Rejected(by: "z", reason: "r")',
      'e.reason',
    ],
  ])('%s', (_, ...body) => {
    expect(reportedBy(...body)).toEqual([]);
  });

  it('decides a match on a value a constructor built', () => {
    expect(
      reportedBy(
        'const e: Decision = Approved',
        'match e:',
        '  case Approved: "a"',
        '  case _: "-"',
      ),
    ).toEqual([heldNoValue]);
  });

  it('is proved of a stable path a payload sub-pattern tests', async () => {
    const held = `${decision}enum Held:\n  Has(d: Decision)\n  Empty\n`;
    const declarations = `${held}fn reasonOf(h: Held) -> String:\n  if h is Has(Rejected(...)): h.d.reason\n  else: "-"\n`;
    expect(codes(declarations)).toEqual([]);
    const body = '`${reasonOf(Has(Rejected(by: "a", reason: "why")))} ${reasonOf(Empty)}`';
    expect(await gives(body, declarations)).toBe('why -');
  });
});

describe('variants tests left sharing a field of one type read it', () => {
  const shared = [
    'enum Ticket:',
    '  Open(owner: String, since: Int)',
    '  Held(owner: String, why: String)',
    '  Closed(since: String)',
    'fn ownerOf(t: Ticket) -> String:',
    '  match t:',
    '    case Open(...) | Held(...): t.owner',
    '    case _: "-"',
    'fn left(t: Ticket) -> String:',
    '  if t is Closed(...): return "-"',
    '  t.owner',
    '',
  ].join('\n');

  it('through alternatives, or the variants an exit left, read through the one held', async () => {
    expect(codes(shared)).toEqual([]);
    const body =
      '`${ownerOf(Open(owner: "o", since: 1))} ${ownerOf(Held(owner: "h", why: "w"))} ${ownerOf(Closed(since: "s"))} ${left(Held(owner: "x", why: "y"))}`';
    expect(await gives(body, shared)).toBe('o h - x');
  });

  it('but not one of two types, nor one a variant lacks, nor written', () => {
    const reading = (read: string) =>
      codes(
        `${shared}fn f(t: Ticket) -> String:\n  let u = t\n  if u is Closed(...): return "-"\n  ${read}\n`,
      );
    expect(reading('u.since.toString()')).toContain(unknownField);
    expect(reading('u.why')).toContain(unknownField);
    expect(reading('u.owner = "z"\n  "-"')).toContain(readOnlyPart);
  });
});

describe('a pattern’s type arguments on a subject narrowed out of its union', () => {
  const boxes = 'struct Box<T> { v: T }\n';
  it('are judged on its declared union, a member it no longer holds reached by no value', () => {
    const body = [
      'fn f() -> Int:',
      '  const r: Box<Int> | Box<String> = Box<Int>{v: 1}',
      '  match r:',
      '    case Box<Int>{v}: v',
      '    case Box<String>{v}: 0',
    ].join('\n');
    expect(codes(boxes + body)).toEqual([heldNoValue]);
  });
});
