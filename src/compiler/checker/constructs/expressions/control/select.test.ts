/**
 * A `select`'s narrowing (§15.4): each case's body starts from the facts after the case futures,
 * never from what a sibling case's body assigned, and what follows joins the cases that end, as
 * `if` and `match` branches do (branches.ts).
 */

import { describe, expect, it } from 'vitest';
import { codesOf } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

describe('select', () => {
  const inbox = "import Inbox from '/std/inbox'";

  it('lets a loop leave through one case while another assigns what the loop tests', () => {
    const source = [
      inbox,
      'ista async fn first(a: Inbox<Int>, b: Inbox<Int>) -> Int:',
      '  let got: Int? = none',
      '  while got == none:',
      '    await select:',
      '      case a.receive() as x:',
      '        got = x',
      '      case b.receive() as y:',
      '        return y',
      '  got',
    ].join('\n');
    expect(codesOf(source)).toEqual([]);
  });

  it("refuses a case reading what a sibling case's body assigned", () => {
    const source = [
      inbox,
      'ista async fn u(a: Inbox<Int>, b: Inbox<Int>) -> Int:',
      '  let got: Int? = none',
      '  await select:',
      '    case a.receive() as x:',
      '      got = x',
      '      0',
      '    case b.receive() as y:',
      '      got + y',
    ].join('\n');
    expect(codesOf(source)).toEqual([checkerDiagnostics.operatorTypes.code]);
  });

  it('joins the cases that end: after it, only what every ending case assigned holds', () => {
    const assignsBoth = (second: string) =>
      [
        inbox,
        'ista async fn f(a: Inbox<Int>, b: Inbox<Int>) -> Int:',
        '  let got: Int? = none',
        '  await select:',
        '    case a.receive() as x: { got = x; 0 }',
        `    case b.receive() as y: ${second}`,
        '  got + 1',
      ].join('\n');
    expect(codesOf(assignsBoth('{ got = y; 0 }'))).toEqual([]);
    expect(codesOf(assignsBoth('0'))).not.toEqual([]);
  });
});
