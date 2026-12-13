/**
 * The lifetime rule on design.md §12's examples: what builds structures, appends, replies, links
 * generically and reaches through weak references is accepted, and every write or call that may
 * close a cycle through a disposable is found where it closes.
 */

import { describe, expect, it } from 'vitest';
import { findingsIn } from './lifetimes.test-kit.ts';

const lease = [
  'shared struct Lease:',
  '  n: Int',
  'fn dispose(self: Lease): ()',
  'shared struct Node:',
  '  lease: Lease',
  '  next: Node? = none',
].join('\n');

/** What refuses a plain listener where an inert one is taken: a capture inertness doesn't allow. */
const refusedCapture = /The function taken here is inert, so what it captures must be inert/u;

/** `body` as the body of `fn subject`, after the lease declarations and `declarations`. */
function inSubject(body: string, declarations: readonly string[] = []): string {
  return [
    lease,
    ...declarations,
    'ista fn subject():',
    ...body.split('\n').map((line) => `  ${line}`),
  ].join('\n');
}

describe('the lifetime rule', () => {
  it('accepts a list built in a loop', () => {
    const source = inSubject(
      [
        'let prev: Node? = none',
        'for i in 0..3:',
        '  prev = new Node{lease: new Lease{n: i}, next: prev}',
      ].join('\n'),
    );
    expect(findingsIn(source)).toEqual([]);
  });

  it('accepts appending at the tail through a fresh node', () => {
    const source = inSubject(
      [
        'let tail = new Node{lease: new Lease{n: 0}}',
        'for i in 0..3:',
        '  const n = new Node{lease: new Lease{n: i}}',
        '  tail->next = n',
        '  tail = n',
      ].join('\n'),
    );
    expect(findingsIn(source)).toEqual([]);
  });

  it('finds a node written into itself, and through a function linking two', () => {
    const source = inSubject(
      ['const a = new Node{lease: new Lease{n: 0}}', 'a->next = a', 'link(a, a)'].join('\n'),
      ['fn link(x: Node, y: Node): x->next = y'],
    );
    expect(findingsIn(source)).toEqual(['10:write', '11:call']);
  });

  it('finds a parent pointer', () => {
    const source = inSubject(
      [
        'const node = new Node{lease: new Lease{n: 0}}',
        'const child = new Node{lease: new Lease{n: 1}}',
        'node->next = child',
        'child->next = node',
      ].join('\n'),
    );
    expect(findingsIn(source)).toEqual(['11:write']);
  });

  it('finds an async call written into what it holds', () => {
    const source = inSubject(
      ['const s = new Shared<Future<Unit, Ista>?>{value: none}', 's->value = worker(s)'].join('\n'),
      ['ista async fn worker(s: Shared<Future<Unit, Ista>?>) -> Unit: ()'],
    );
    expect(findingsIn(source)).toEqual(['10:write']);
  });

  it("finds a slot's own pending take put into it", () => {
    const source = inSubject(
      [
        'const s = Slot.create<Pending>()',
        'const t = s.take()',
        'const put = s.put(Pending{take: t})',
      ].join('\n'),
      ['struct Pending:', '  take: Future<Pending, Ista>'],
    );
    expect(findingsIn(source)).toEqual(['12:call']);
  });

  it('accepts a generic link used with a value', () => {
    const source = inSubject(['const s = new Shared<Int?>{value: none}', 'link(s, 3)'].join('\n'), [
      'fn link<T>(a: Shared<T?>, esc b: T): a->value = b',
    ]);
    expect(findingsIn(source)).toEqual([]);
  });

  it('accepts a closure calling itself through its captured `let`', () => {
    const source = inSubject('let f: fn() -> Int = fn: f()\n_ = f()');
    expect(findingsIn(source)).toEqual([]);
  });

  it('finds a closure holding a disposable written into its own cell', () => {
    const source = inSubject(
      [
        'const l = new Lease{n: 1}',
        'let f: fn() -> Int = fn: l->n',
        'f = fn: l->n + f()',
        '_ = f()',
      ].join('\n'),
    );
    expect(findingsIn(source)).toEqual(['10:write']);
  });

  it.each([
    [
      'accepts a closure holding a disposable, but not the cell, written into',
      ['const l = new Lease{n: 1}', 'f = fn: l->n'],
      [],
    ],
    [
      'finds a closure holding a disposable written into',
      ['const l = new Lease{n: 1}', 'f = fn: l->n + f()'],
      ['10:write'],
    ],
  ])('%s a captured `let` and a transient alike (§7.1)', (_title, body, found) => {
    const sourceOf = (declared: string) =>
      inSubject([`${declared} f: fn() -> Int = fn: 0`, ...body, '_ = f()'].join('\n'));
    expect(findingsIn(sourceOf('let'))).toEqual(found);
    expect(findingsIn(sourceOf('transient let'))).toEqual(found);
  });

  it('accepts a reader held in a transient while a callback runs, restored on exit', () => {
    const source = [
      lease,
      'shared struct Reader:',
      '  reads: Array<Int> = []',
      'fn with(ctx: Reader, callback: fn(Reader?) -> Unit):',
      '  transient let current: Reader? = none',
      '  const outer = current',
      '  current = ctx',
      '  const cleanup = onExit(fn(): {',
      '    current = outer',
      '  })',
      '  callback(outer)',
    ].join('\n');
    expect(findingsIn(source)).toEqual([]);
  });

  it('finds the value a transient holds, which outer calls share, written into itself', () => {
    const source = inSubject(
      ['transient let node = new Node{lease: new Lease{n: 1}}', 'node->next = node'].join('\n'),
    );
    expect(findingsIn(source)).toEqual(['9:write']);
  });

  it('accepts a cycle that reaches no disposable', () => {
    const source = inSubject(['const r = new Ring{}', 'r->next = r'].join('\n'), [
      'shared struct Ring:',
      '  next: Ring? = none',
    ]);
    expect(findingsIn(source)).toEqual([]);
  });

  describe('an observer whose listener captures its owner (proposal 14)', () => {
    /**
     * An emitter keeping listeners of `listener`, and a model holding `holds` that `wire` wires to
     * a listener capturing it, `g` and `l`.
     */
    const observer = (listener: string, holds = 'tag: Int = 0', body = 'm->count += 1') =>
      [
        lease,
        `shared struct Emitter { listeners: Array<${listener}> = [] }`,
        `fn on(self: Emitter, esc f: ${listener}): self->listeners = [...self->listeners, f]`,
        `shared struct Model { emitter: Emitter, count: Int = 0, ${holds} }`,
        'ista fn wire(m: Model, g: fn(Int) -> Int, l: Lease):',
        `  ista fn bump(n: Int): ${body}`,
        '  m->emitter.on(bump)',
      ].join('\n');

    it('accepts it where listeners are inert, the cycle reaching no disposable', () => {
      expect(findingsIn(observer('inert ista fn(Int) -> Unit'))).toEqual([]);
    });

    it('finds it (5721/5722) where listeners are plain or the model holds a Future', () => {
      expect(findingsIn(observer('ista fn(Int) -> Unit'))).toEqual(['12:call']);
      expect(
        findingsIn(observer('ista fn(Int) -> Unit', 'pending: Future<Int, Ista>? = none')),
      ).toEqual(['12:call']);
      const direct = observer('ista fn(Int) -> Unit', 'tag: Int = 0', 'm->count += l->n').replace(
        'm->emitter.on(bump)',
        'm->emitter->listeners = [bump]',
      );
      expect(findingsIn(direct)).toEqual(['12:write']);
    });

    it.each([
      ['the model holds a disposable', 'lease: Lease', 'm->count += 1'],
      ['the model holds a Future', 'pending: Future<Int, Ista>? = none', 'm->count += 1'],
      ['the listener captures a plain function', 'tag: Int = 0', 'm->count += g(n)'],
      ['the listener captures a disposable', 'tag: Int = 0', 'm->count += l->n'],
    ])('refuses an inert listener when %s', (_title, holds, body) => {
      expect(() => findingsIn(observer('inert ista fn(Int) -> Unit', holds, body))).toThrow(
        refusedCapture,
      );
    });
  });

  it('dispatches a call on an `any` type met by another `any` type without crashing', () => {
    const source = inSubject(
      ['const s: any(SubTrait) = SubImpl', 'const l: any(Linker) = s', '_ = l.connect()'].join(
        '\n',
      ),
      [
        'trait SubTrait:',
        '  fn dummy(self: Self) -> Int',
        'struct SubImpl',
        'fn dummy(self: SubImpl) -> Int: 0',
        'trait Linker:',
        '  fn connect(self: Self) -> Int',
        'fn connect(self: any(SubTrait)) -> Int: self.dummy()',
      ],
    );
    expect(findingsIn(source)).toEqual([]);
  });

  it('keeps sibling handle fields of a struct parameter apart until the caller links them', () => {
    const source = inSubject(
      [
        'const a = new Node{lease: new Lease{n: 1}}',
        'const b = new Node{lease: new Lease{n: 2}}',
        'linkPair(Pair{a, b})',
        'linkPair(Pair{a, b: a})',
      ].join('\n'),
      ['struct Pair { a: Node, b: Node }', 'fn linkPair(esc p: Pair): p.a->next = p.b'],
    );
    expect(findingsIn(source)).toEqual(['13:call']);
  });

  it("reads a spread's field as the field it names", () => {
    const source = inSubject(
      [
        'const a = new Node{lease: new Lease{n: 1}}',
        'const b = new Node{lease: new Lease{n: 2}}',
        'linkSpread(Pair{a, b})',
        'linkSpread(Pair{a, b: a})',
      ].join('\n'),
      [
        'struct Pair { a: Node, b: Node }',
        'fn linkSpread(esc p: Pair):',
        '  const q = Pair{...p}',
        '  q.a->next = p.b',
      ],
    );
    expect(findingsIn(source)).toEqual(['15:call']);
  });

  it('keeps a link directed: what is written gains nothing of what it is written into', () => {
    const source = inSubject(
      [
        'const a = new Node{lease: new Lease{n: 1}}',
        'const b = new Node{lease: new Lease{n: 2}}',
        'const c = new Node{lease: new Lease{n: 3}}',
        'const d = new Node{lease: new Lease{n: 4}}',
        'link(a, d)',
        'link(a, b)',
        'link(d, b)',
        'b->next = c',
      ].join('\n'),
      ['fn link(x: Node, y: Node): x->next = y'],
    );
    expect(findingsIn(source)).toEqual([]);
  });

  // A closure is checked for any values of what it captures where it is made (design.md §5.6).
  it('requires apart of a value written twice only what it may reach', () => {
    const source = inSubject(
      [
        'const n = new Node{lease: new Lease{n: 1}}',
        'const box = new Node{lease: new Lease{n: 2}}',
        'const p = new Node{lease: new Lease{n: 3}, next: box}',
        'storeBoth(p, box, n)',
        'fn save():',
        '  box->next = n',
        'save()',
      ].join('\n'),
      ['fn storeBoth(p: Node, box: Node, n: Node):', '  p->next = n', '  box->next = n'],
    );
    expect(findingsIn(source)).toEqual(['15:closure']);
  });

  it('finds what a function a default calls back does, through the default', () => {
    const source = [
      lease,
      'fn link(a: Node, b: Node = makeNode()):',
      '  a->next = b',
      'fn makeNode() -> Node:',
      '  const x = new Node{lease: new Lease{n: 1}}',
      '  x->next = x',
      '  link(x, x)',
      '  x',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['11:write', '12:call']);
  });

  it('finds what a function a field default calls back does, through the default', () => {
    const source = [
      'shared struct Lease:',
      '  n: Int',
      'fn dispose(self: Lease): ()',
      'shared struct Cell:',
      '  lease: Lease = fresh()',
      '  next: Cell? = none',
      'fn fresh() -> Lease:',
      '  const c = new Cell{}',
      '  c->next = c',
      '  new Lease{n: 1}',
    ].join('\n');
    expect(findingsIn(source)).toEqual(['9:write']);
  });

  it('ends on a recursive default passing a part of an earlier parameter', () => {
    const source = [
      lease,
      'struct Box:',
      '  a: Node',
      '  b: Node',
      '  next: Shared<Box>',
      'fn walk(x: Box, z: Node, y: Int = { x.a->next = z; walk(x.next->value, z, 0) }) -> Int: y',
      'fn use(esc box: Box):',
      '  const n = new Node{lease: new Lease{n: 1}}',
      '  _ = walk(box, n)',
      '  _ = walk(box, box.a)',
    ].join('\n');
    // Its own call is one too: in a recursive group, `x.next->value` is `x`, which reaches `z`.
    expect(findingsIn(source)).toEqual(['11:call', '15:call']);
  });

  it('relates the parts of an input of a recursive group, named whole there', () => {
    const source = inSubject(
      ['const x = new Node{lease: new Lease{n: 1}}', 'linkRec(Pair{a: x, b: x}, 1)'].join('\n'),
      [
        'struct Pair:',
        '  a: Node',
        '  b: Node',
        'fn linkRec(esc p: Pair, n: Int) -> ():',
        '  p.a->next = p.b',
        '  if n > 0:',
        '    linkRec(p, n - 1)',
      ],
    );
    expect(findingsIn(source)).toEqual(['11:write']);
  });

  it("relates a function's result to what it returns, not to what its defaults give", () => {
    const source = inSubject(
      [
        'const x = new Node{lease: new Lease{n: 0}}',
        'const fresh = makeFresh(x)',
        'x->next = fresh',
      ].join('\n'),
      ['fn makeFresh(a: Node, unused: Node = a) -> Node:', '  new Node{lease: new Lease{n: 1}}'],
    );
    expect(findingsIn(source)).toEqual([]);
  });

  it('relates only the parts a helper linked, so the other part is no cycle of its own', () => {
    const source = inSubject(
      [
        'const a = new Node{lease: new Lease{n: 0}}',
        'const b = new Node{lease: new Lease{n: 1}}',
        'linkDuo(Duo{first: a, second: b})',
        'b->lease = new Lease{n: 2}',
        'b->next = a',
      ].join('\n'),
      [
        'struct Duo { first: Node, second: Node }',
        'fn linkDuo(esc d: Duo): d.first->next = d.second',
      ],
    );
    expect(findingsIn(source)).toEqual(['14:write']);
  });
});
