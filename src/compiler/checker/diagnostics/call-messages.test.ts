/**
 * Call messages that lead to a fix: a key outside a `keyof` parameter's union names the union and
 * the key (5131), and a bare variant a prelude type shares its name with says to qualify it (5108).
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../../compile.test-kit.ts';
import { reported } from '../check.test-kit.ts';

const bareMismatch = /Expected K\b/u;

/** The messages `text` is reported with, as module `main.ista`. */
function messagesOf(text: string): readonly string[] {
  const program = stdProgramOf({ 'main.ista': text });
  checkedAfterStd(program);
  return diagnosedAt(program, 'main.ista').diagnostics.map(({ message }) => message);
}

describe('the messages', () => {
  const keyed = [
    "import Encodable from '/std/json'",
    'struct Table<R> { _key: String }',
    'struct Balance { person: String, days: Int }',
    'fn eq<R: { [_]: Encodable }, K in keyof(R)>(self: Table<R>, field: K, value: R[K]) -> Int: 0',
  ];

  it.each([
    ['a literal', 'fn use(t: Table<Balance>) -> Int: t.eq("persn", "u1")'],
    ['a constant', 'fn use(t: Table<Balance>) -> Int:\n  const f = "persn"\n  t.eq(f, "u1")'],
  ])('name the union and the key of %s outside a member parameter', (_name, use) => {
    const [message] = messagesOf([...keyed, use].join('\n'));
    expect(message).toContain('"days" | "person"');
    expect(message).toContain('"persn"');
    expect(message).not.toMatch(bareMismatch);
  });

  it('say, for a variant a prelude type shares its name with, to qualify it', () => {
    const outcome = [
      'struct Decision { ok: Bool }',
      'struct Cancel { reason: String }',
      'enum Outcome { Decided(decision: Decision), Cancelled(cancel: Cancel) }',
    ];
    const bare = [
      ...outcome,
      'fn f(o: Outcome) -> String:',
      '  match o:',
      '    case Decided(d): "d"',
      '    case Cancelled(c): c.reason',
      'fn g(c: Cancel) -> Outcome: Cancelled(c)',
    ];
    const messages = messagesOf(bare.join('\n'));
    expect(messages).toHaveLength(2);
    for (const message of messages) {
      expect(message).toContain('Outcome.Cancelled');
    }
    const qualified = [
      ...outcome,
      'fn f(o: Outcome) -> String:',
      '  match o:',
      '    case Outcome.Decided(d): "d"',
      '    case Outcome.Cancelled(c): c.reason',
      'fn g(c: Cancel) -> Outcome: Outcome.Cancelled(c)',
    ];
    expect(reported(qualified.join('\n')).codes).toEqual([]);
  });
});
