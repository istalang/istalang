/**
 * Call messages that lead to a fix: a key outside a `keyof` parameter's union names the union and
 * the key (5131), a bare variant a prelude type shares its name with says to qualify it (5108), and
 * a context written as a shape is named by it, not by its fields' types (5553, 5554), a member a
 * module of the program exports unimported names the import (5214), a call through a trait on a
 * union that can't find the trait's type argument says to narrow the union, not to write type
 * arguments nobody can (5100), and a `drop` offers only the words its parameter's type takes (5705).
 */

import { describe, expect, it } from 'vitest';
import { codesOf, diagnosedMain } from '../check.test-kit.ts';

const bareMismatch = /Expected K\b/u;

/** The messages `text` is reported with, as module `main.ista` beside the modules `others`. */
function messagesOf(
  text: string,
  others: Readonly<Record<string, string>> = {},
): readonly string[] {
  return diagnosedMain(text, others).diagnostics.map(({ message }) => message);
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

  describe('of a member no import brings', () => {
    const bags = 'struct Bag { items: Array<Int> }';
    const tools = [
      "from './bags' import Bag",
      'fn weigh(self: Bag) -> Int: self.items.length',
      'fn get weight(self: Bag) -> Int: self.items.length',
      'fn empty() -> Bag: Bag{items: []}',
    ].join('\n');

    it('name the module exporting a function of that name taking the receiver', () => {
      const main = "from './tools' import empty\nfn total() -> Int: empty().weigh()";
      const others = { 'bags.ista': bags, 'tools.ista': tools };
      expect(messagesOf(main, others)).toEqual([
        "Bag has no field or method 'weigh'; '/pkg/tools' exports one taking it: from '/pkg/tools' import weigh.",
      ]);
    });

    it('name the module exporting a getter of that name for a read', () => {
      const main = "from './tools' import empty\nfn total() -> Int: empty().weight";
      const others = { 'bags.ista': bags, 'tools.ista': tools };
      expect(messagesOf(main, others)).toEqual([
        "Bag has no field 'weight'; '/pkg/tools' exports one taking it: from '/pkg/tools' import weight.",
      ]);
    });

    const figures = [
      'trait Area { fn area(self: Self) -> Int }',
      'struct Sq { side: Int }',
      'struct Re { w: Int, h: Int }',
      'fn area(self: Sq) -> Int: self.side * self.side',
      'fn area(self: Re) -> Int: self.w * self.h',
    ].join('\n');

    it('name the trait whose import lets a union call through its members', () => {
      const main = "from './figures' import Sq, Re\nfn total(s: Sq | Re) -> Int: s.area()";
      expect(messagesOf(main, { 'figures.ista': figures })).toEqual([
        "Sq | Re has no field or method 'area'; its members may be called through the trait 'Area' of '/pkg/figures': from '/pkg/figures' import Area.",
      ]);
    });

    it.each([
      ['imported already', "from './figures' import Sq, Area"],
      ['not imported', "from './figures' import Sq"],
    ])('name no trait a member of the union does not meet, %s', (_name, imports) => {
      const main = `${imports}\nfn total(s: Sq | Int) -> Int: s.area()`;
      expect(messagesOf(main, { 'figures.ista': figures })).toEqual([
        "Sq | Int has no field or method 'area'.",
      ]);
    });

    it('name nothing where no module exports one taking the receiver', () => {
      const main = "from './figures' import Sq\nfn total(n: Int, s: Sq) -> Int: n.area() + s.side";
      expect(messagesOf(main, { 'figures.ista': figures })).toEqual([
        "Int has no field or method 'area'.",
      ]);
    });
  });

  it('say, for a call through a trait on a union, that its members are not asked', () => {
    const loop =
      'fn count(u: Array<Int> | Array<String>) -> Int:\n  let n = 0\n  for x in u: n += 1\n  n';
    expect(messagesOf(loop)).toEqual([
      "Can't infer 'T' of 'Iterable' for 'iterate' on Array<Int> | Array<String>: a union's members aren't asked which 'Iterable' they agree on, so narrow it to one member first (§8.2).",
    ]);
  });

  it('name the members of a union written through an alias', () => {
    const loop = [
      'type Both = Array<Int> | Array<String>',
      'fn count(u: Both) -> Int:\n  let n = 0\n  for x in u: n += 1\n  n',
    ].join('\n');
    expect(messagesOf(loop).join()).toContain("for 'iterate' on Array<Int> | Array<String>:");
  });

  describe("of a 'drop' of a plain parameter", () => {
    const dropping = (parameter: string) => `fn f(${parameter}):\n  drop x`;
    const guard = [
      'shared struct Lock { held: Bool }',
      'fn dispose(self: Lock): self->held = false',
      'struct Guard { lock: Lock }',
    ].join('\n');

    it.each([
      [
        'both words for a type taking both',
        `${guard}\n${dropping('x: Guard')}`,
        "write 'mut' or 'esc' to own it",
      ],
      ["'esc' alone for a function value", dropping('x: fn() -> Int'), "write 'esc' to own it"],
    ])('offer %s', (_name, text, advice) => {
      const [message] = messagesOf(text);
      expect(message).toContain(advice);
    });

    it('offer no word for a handle, which takes none', () => {
      expect(messagesOf(`ista async ${dropping('x: Future<Int, Ista>')}`)).toEqual([
        "'x' can't be dropped: it is a plain parameter, whose value the call holds, and Future<Int, Ista> takes no word to own it by.",
      ]);
    });
  });
});
