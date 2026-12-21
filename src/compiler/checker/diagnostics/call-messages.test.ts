/**
 * Call messages that lead to a fix: a key outside a `keyof` parameter's union names the union and
 * the key (5131), a bare variant a prelude type shares its name with says to qualify it (5108), and
 * a context written as a shape is named by it, not by its fields' types (5553, 5554).
 */

import { describe, expect, it } from 'vitest';
import { codesOf, diagnosedMain } from '../check.test-kit.ts';

const bareMismatch = /Expected K\b/u;

/** The messages `text` is reported with, as module `main.ista`. */
function messagesOf(text: string): readonly string[] {
  return diagnosedMain(text).diagnostics.map(({ message }) => message);
}

describe('the messages', () => {
  const keyed = [
    "from '/std/json' import Encodable",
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
    expect(codesOf(qualified.join('\n'))).toEqual([]);
  });

  describe('of a context written as a shape', () => {
    const shapes = [
      'struct Hidden { n: Int }',
      'shape Making { view: Hidden }',
      'shape Reading { view: Int }',
      'fn made() using Making as c -> Int: c.view.n',
      'struct Reader {}',
      'fn op_call(self: Reader) using Reading as c -> Int: c.view',
    ];

    it('name both shapes, and a callable struct by what its call writes', () => {
      const use = 'fn f() using Making -> Int:\n  const r = Reader\n  r()';
      expect(messagesOf([...shapes, use].join('\n'))).toEqual([
        "'r' needs a 'Reading' context, and the nearest 'view' provided here is a 'Making' context's (§6.1).",
      ]);
    });

    it('advise the shape where nothing provides it', () => {
      expect(messagesOf([...shapes, 'fn f() using{} -> Int: made()'].join('\n'))).toEqual([
        "'made' needs a 'Making' context, and nothing here provides 'view': call it in a function whose 'using' clause is 'Making' (§6.1).",
      ]);
    });

    it('name a braces clause by its field', () => {
      const use = 'fn g() using{view: Int} -> Int: view\nfn f() using Making -> Int: g()';
      expect(messagesOf([...shapes, use].join('\n'))).toEqual([
        "'g' takes 'view: Int' from its context, and the nearest 'view' provided here is a 'Making' context's (§6.1).",
      ]);
    });
  });
});
