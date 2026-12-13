/**
 * A `let` narrows by what is assigned to it, its initializer too, and by tests, until something may
 * change it (proposal 19, Rule 2): a loop, a nested function, `&`. A type written is the upper
 * bound of what it holds: a declaration starts narrowed to the members of a union its initializer
 * may be, as an assignment does, and a type no union keeps what it is. A transient never narrows.
 */

import { describe, expect, it } from 'vitest';
import { codes, gives, operatorTypes, typeMismatch } from './narrowing.test-kit.ts';

const notSendable = 5020;

describe('a let narrows', () => {
  it.each([
    ['by an assignment', 'let x: Int? = none\n  x = 5\n  x + 1', 6],
    ['by a test', 'let x: Int? = id(5)\n  if x != none: x + 1 else: 0', 6],
    [
      'as C#’s var, declaring what it was narrowed from',
      'const a: Int? = id(5)\n  if a == none: return "n"\n  let y = a\n  const b = y + 1\n  y = none\n  b',
      6,
    ],
  ])('%s', async (_, body, result) => {
    expect(
      await gives(`const r = {\n  ${body}\n}\n\`\${r}\``, 'fn id(x: Int?) -> Int?:\n  x'),
    ).toBe(String(result));
  });

  it('by its initializer, the type written its upper bound', () => {
    expect(codes('fn f() -> Int:\n  let x: Int? = 5\n  const y = x + 1\n  x = none\n  y')).toEqual(
      [],
    );
    expect(codes('fn f() -> Int:\n  let x: Int? = 5\n  x = "s"\n  0')).toEqual([typeMismatch]);
    expect(codes('fn f(c: Bool) -> Int:\n  let x: Int? = 5\n  if c: x = none\n  x + 1')).toEqual([
      operatorTypes,
    ]);
  });

  it('to the members of a union its initializer may be, a type no union keeping what it is', () => {
    expect(codes('fn f() -> Int:\n  const x: Int | String = 1\n  x + 1')).toEqual([]);
    expect(
      codes('fn f() -> Int:\n  let xs: Array<Int?> = [1]\n  xs.push(none)\n  xs.length()'),
    ).toEqual([]);
    // The lambda converted into the type written holds that type: its result stays optional.
    const converted =
      'fn f() -> Int:\n  const g: fn(Int) -> Int? = fn(x: Int) -> Int: x\n  g(1) ?? 0';
    expect(codes(converted)).toEqual([]);
  });

  it('not by a value converted into a member no type says, which leaves what follows as it was', () => {
    const body = [
      'fn id(x: Int?) -> Int?: x',
      'fn f() -> Int:',
      '  const x: Float? = 3',
      '  const z = id(1)',
      '  if z != none: z + 1 else: 0',
    ].join('\n');
    expect(codes(body)).toEqual([]);
  });

  it('never as a transient, which every call nested in the outermost one shares', () => {
    const body = 'fn f() -> Int:\n  transient let x: Int? = none\n  if x == none: x = 1\n  x ?? 0';
    expect(codes(body)).toEqual([]);
  });

  it('not when a lambda assigns it', () => {
    expect(
      codes(
        'fn f() -> Int:\n  let x: Int? = 1\n  fn g():\n    x = none\n  if x != none: x + 1 else: 0',
      ),
    ).toEqual([operatorTypes]);
  });

  it.each([
    [
      'a lambda created before a later assignment sees none of its facts',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  const g = fn() -> Int: x + 1\n  x = none\n  g()',
      [operatorTypes],
    ],
    [
      'a local fn before a later assignment sees none of its facts',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  fn g() -> Int: x + 1\n  x = 2\n  g()',
      [operatorTypes],
    ],
    [
      'a lambda created after the last assignment sees its facts',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  const g = fn() -> Int: x + 1\n  g()',
      [],
    ],
    [
      'a lambda after an assignment in a loop that ended sees its facts',
      'fn f(xs: Array<Int>) -> Int:\n  let x: Int? = none\n  for v in xs:\n    x = 1\n  x = 1\n  const g = fn() -> Int: x + 1\n  g()',
      [],
    ],
    [
      'a lambda sees the facts of an assignment of another let',
      'fn f() -> Int:\n  let x: Int? = none\n  let y: Int? = none\n  x = 1\n  const g = fn() -> Int: x + 1\n  y = 2\n  g()',
      [],
    ],
    [
      'a trailing lambda before a later assignment sees none of its facts',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  const a = [1].map { x + it }\n  x = 2\n  0',
      [operatorTypes],
    ],
    [
      'a lambda in a loop assigning the outer let, written before the assignment, sees none of its facts',
      'fn f(xs: Array<Int>) -> Int:\n  let x: Int? = none\n  x = 1\n  for v in xs:\n    const g = fn() -> Int: x + 1\n    x = 2\n  0',
      [operatorTypes],
    ],
    [
      'a lambda in a loop assigning the outer let sees none of its facts even before the assignment',
      'fn f(xs: Array<Int?>) -> Int:\n  let x: Int? = none\n  for v in xs:\n    if x != none:\n      const g = fn() -> Int: x + 1\n    x = v\n  0',
      [operatorTypes],
    ],
    [
      'a local fn in a while assigning the outer let sees none of its facts',
      'fn f(c: Bool) -> Int:\n  let x: Int? = none\n  x = 1\n  while c:\n    fn g() -> Int: x + 1\n    x = 2\n  0',
      [operatorTypes],
    ],
    [
      'a lambda in a loop that does not assign the let sees its facts',
      'fn f(xs: Array<Int>) -> Int:\n  let x: Int? = none\n  x = 1\n  for v in xs:\n    const g = fn() -> Int: x + 1\n  0',
      [],
    ],
    [
      'a lambda in a loop sees the facts of a let declared inside it, though assigned there',
      'fn f(xs: Array<Int>) -> Int:\n  for v in xs:\n    let x: Int? = none\n    x = v\n    const g = fn() -> Int: x + 1\n  0',
      [],
    ],
    [
      'a lambda in a loop sees none of the facts of a let declared inside it, assigned after',
      'fn f(xs: Array<Int>) -> Int:\n  for v in xs:\n    let x: Int? = none\n    x = 1\n    const g = fn() -> Int: x + 1\n    x = 2\n  0',
      [operatorTypes],
    ],
    [
      'a lambda assigning the let leaves it unnarrowed by assignment',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  const g = fn(): { x = none; 1 }\n  x + 1',
      [operatorTypes],
    ],
    [
      'a lambda assigning the let leaves it unnarrowed by a test',
      'fn f() -> Int:\n  let x: Int? = none\n  const g = fn(): { x = none; 1 }\n  if x != none: x + 1 else: 0',
      [operatorTypes],
    ],
    [
      'a local fn assigning the let, written after its use, leaves it unnarrowed',
      'fn f() -> Int:\n  let x: Int? = none\n  fn g():\n    x = none\n  x = 1\n  x + 1',
      [operatorTypes],
    ],
  ])('%s', (_, source, expected) => {
    expect(codes(source)).toEqual(expected);
  });

  it('a closure sees the facts, and is judged sendable by the declared types it captures', () => {
    const closure = (declared: string) =>
      `fn f(v: ${declared}) -> Int:\n  if v is Int:\n    const g: sendable fn() -> Int = fn() -> Int: v + 1\n    return g()\n  0`;
    expect(codes(closure('Int | String'))).toEqual([]);
    expect(codes(closure('Int | Future<Int>'))).toEqual([notSendable]);
  });

  it.each([
    [
      'an assignment of a narrowed value teaches it',
      'fn f(x: Int?) -> Int:\n  if x == none: return 0\n  let y: Int? = none\n  y = x\n  y + 1',
      [],
    ],
    [
      'an assignment of a wider value forgets',
      'fn f(x: Int?) -> Int:\n  let y: Int? = none\n  y = 1\n  y = x\n  y + 1',
      [operatorTypes],
    ],
    [
      'an assignment reads its value before it teaches',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  x = x + 1\n  x + 1',
      [],
    ],
    [
      'an assignment of none teaches None',
      'fn f() -> Int:\n  let x: Int? = none\n  x = 1\n  x = none\n  x + 1',
      [operatorTypes],
    ],
    [
      'a branch assigning in each arm joins them',
      'fn f(c: Bool) -> Int:\n  let x: Int? = none\n  if c: x = 1 else: x = 2\n  x + 1',
      [],
    ],
    [
      'a branch assigning in one arm forgets',
      'fn f(c: Bool) -> Int:\n  let x: Int? = none\n  x = 1\n  if c: x = none\n  x + 1',
      [operatorTypes],
    ],
    [
      'let y = x declares x’s type, narrowed as x reads',
      'fn f(x: Int?) -> Int:\n  if x == none: return 0\n  let y = x\n  y = 2\n  y + 1',
      [],
    ],
    [
      'let y = x lets y be assigned none, which narrows it to None',
      'fn f(x: Int?) -> Int:\n  if x == none: return 0\n  let y = x\n  y = none\n  y + 1',
      [operatorTypes],
    ],
    [
      'let y = x refuses what x’s declared type does',
      'fn f(x: Int?) -> Int:\n  if x == none: return 0\n  let y = x\n  y = "s"\n  0',
      [typeMismatch],
    ],
    [
      'a destructuring assignment never leaves a narrowing it can’t vouch for',
      'fn f() -> Int:\n  let a: Int? = none\n  let b: Int? = none\n  a = 1\n  b = none\n  (a, b) = (b, a)\n  a + 1',
      [operatorTypes],
    ],
  ])('%s', (_, source, expected) => {
    expect(codes(source)).toEqual(expected);
  });

  it.each([
    [
      'a union let assigned a member',
      '`${f(true)}${f(false)}`',
      'fn f(c: Bool) -> String:\n  let x: Int | String = "a"\n  if c: x = 5\n  match x:\n    case Int: "i"\n    case String: "s"',
      'is',
    ],
    [
      'a let assigned in a loop and read narrowed',
      '`${f()}`',
      'fn f() -> Int:\n  let x: Int? = none\n  let t = 0\n  for v in [1, 2, 3]:\n    x = v\n    t += x + 1\n  t',
      '9',
    ],
    [
      'a while guard that fails on a let the body assigned',
      '`${f()}`',
      'fn f() -> Int:\n  let x: Int? = none\n  let n = 0\n  while x == none:\n    n += 1\n    if n > 2: x = n\n  x + 10',
      '13',
    ],
    [
      'let y = x of a trait object re-boxes on its copy',
      '`${f(5)}${f("s")}`',
      'fn f(a: any(Stringable)) -> String:\n  let y = a\n  if y is Int:\n    return `i${y + 1}`\n  y = "zz"\n  `${y}`',
      'i6zz',
    ],
    [
      'a labelled continue skips the rest of the outer turn',
      '`${f()}`',
      'fn id(x: Int?) -> Int?:\n  x\nfn f() -> Int:\n  let t = 0\n  outer: for a in [1, 2]:\n    for b in [id(1), id(none)]:\n      if b == none: continue outer\n      t += b + 1\n  t',
      '4',
    ],
    [
      'a while true left by a break after an assignment',
      '`${f(1)}${f(none)}`',
      'fn f(x: Int?) -> Int:\n  let r = 0\n  while true:\n    if x == none: return -1\n    r = x\n    break\n  x + r',
      '2-1',
    ],
    [
      'a chain over a let narrowed to none gives none',
      '`${f()}`',
      'struct Count { n: Int }\nfn f() -> Int:\n  let c: Count? = none\n  c?.n ?? 9',
      '9',
    ],
    [
      'a compound assignment passes its narrowed value as the operator takes it',
      '`${f()}`',
      'struct Count { n: Int }\nfn op_add(left: Count?, right: Int) -> Count: Count{n: (left?.n ?? 0) + right}\nfn f() -> Int:\n  let c: Count? = none\n  c += 5\n  let d = Count{n: 1}\n  d += 2\n  c.n * 10 + d.n',
      '53',
    ],
    [
      'a narrowed literal member is passed by `&`',
      '`${f()}`',
      'fn clear(self: &"draft"): self = "draft"\nfn clear(self: &Int): self = 0\nfn f() -> String:\n  let x: "draft" | Int = "draft"\n  x.clear()\n  `${x}`',
      'draft',
    ],
    [
      // A generic `&T` takes a member of one value whole, as declared: its write lands in the union.
      'a narrowed literal or none member passed to a generic `&T` is written whole',
      '`${f()}`',
      'fn put<T>(x: &T, esc v: T): x = v\nfn f() -> String:\n  let x: "draft" | Int = "draft"\n  put(&x, 3)\n  let n: Int? = none\n  put(&n, 4)\n  `${x} ${n ?? 0}`',
      '3 4',
    ],
  ])('runs: %s', async (_, body, declarations, result) => {
    expect(await gives(body, declarations)).toBe(result);
  });
});

describe('writing through a narrowed let acts on its value', () => {
  const box =
    'struct Box:\n  v: Int\nfn grow(self: &Box):\n  self.v += 1\nfn fill(b: &Box?):\n  b = Box{v: 100}\nfn id(b: Box?) -> Box?:\n  b';

  it.each([
    ['a field written', 'b.v = 2', 2],
    ['an &self method', 'b.grow()', 2],
  ])('%s', async (_, write, result) => {
    expect(
      await gives(
        `let b: Box? = id(Box{v: 1})\nif b != none:\n  ${write}\n  return \`\${b.v}\`\n"none"`,
        box,
      ),
    ).toBe(String(result));
  });

  it.each([
    [
      'a &Box parameter takes the present Box',
      'let b: Box? = id(Box{v: 1})\nif b != none:\n  take(&b)\n  return `${b.v}`\n"none"',
      '2',
    ],
    [
      'a &Int parameter takes the present Int',
      'let x: Int? = id(1)\nif x != none:\n  inc(&x)\n  return `${x}`\n"none"',
      '2',
    ],
  ])('passing it by & to a parameter of its narrowed type: %s', async (_, body, result) => {
    const declarations = `${box}\nfn take(b: &Box):\n  b.v += 1\nfn inc(x: &Int):\n  x += 1\nfn idInt(x: Int?) -> Int?:\n  x`;
    expect(await gives(body.replace('id(1)', 'idInt(1)'), declarations)).toBe(result);
  });

  it('passing it by & forgets what is known of it', async () => {
    expect(
      await gives('let b: Box? = id(none)\nif b == none:\n  fill(&b)\n`${b?.v ?? 0}`', box),
    ).toBe('100');
  });

  it.each([
    ['assigned', 'let b: Int? = none\nb = 2\nclr(&b)\n`${b ?? 7}${b == none}`'],
    [
      'tested',
      'let b: Int? = idInt(2)\nif b != none:\n  clr(&b)\n  return `${b ?? 7}${b == none}`\n"skip"',
    ],
    [
      'beside a parameter taking its narrowed view',
      'let a: Int? = none\nlet b: Int? = none\na = 1\nb = 2\ntwo(&a, &b)\n`${a}${b ?? 7}${b == none}`',
    ],
  ])(
    'passing it by & to a parameter of its declared type, which sets it to none: %s',
    async (name, body) => {
      const declarations =
        'fn clr(b: &Int?):\n  b = none\nfn two(a: &Int, b: &Int?):\n  b = none\nfn idInt(x: Int?) -> Int?:\n  x';
      expect(await gives(body, declarations)).toBe(name.startsWith('beside') ? '17true' : '7true');
    },
  );

  it('a generic taking two & places infers from the declared types of a narrowed one', () => {
    const swap = 'fn swap<T>(a: &T, b: &T):\n  const t = a\n  a = b\n  b = t\n';
    const call = (guard: string) =>
      `${swap}fn f(x: Int?, y: Int?) -> Int:\n  let a = x\n  let b = y\n  ${guard}:\n    swap(&a, &b)\n  a ?? 0`;
    expect(codes(call('if true'))).toEqual([]);
    expect(codes(call('if a != none'))).toEqual([]);
    expect(codes(call('if b == none'))).toEqual([]);
  });

  it('passing it by & to a generic parameter infers from the narrowed type, as any narrowed name does', async () => {
    const declarations =
      'fn add<T>(xs: &Array<T>, esc v: T):\n  xs.push(v)\nfn idArray(xs: Array<Int>?) -> Array<Int>?:\n  xs';
    expect(
      await gives(
        'let xs: Array<Int>? = idArray([1])\nif xs != none:\n  add(&xs, 2)\n  return `${xs.length()}`\n"none"',
        declarations,
      ),
    ).toBe('2');
  });

  it('a compound assignment reads it narrowed', async () => {
    expect(
      await gives(
        'let x: Int? = id(1)\nif x != none:\n  x += 1\n  return `${x}`\n"none"',
        'fn id(x: Int?) -> Int?:\n  x',
      ),
    ).toBe('2');
  });

  it('&x to a parameter of its declared type forgets it where the call stands', () => {
    const cleared =
      'struct Box:\n  v: Int\nfn id(b: Box?) -> Box?:\n  b\nfn clear(b: &Box?):\n  b = none\nfn f() -> Int:\n  let b = id(Box{v: 1})\n  b = Box{v: 2}\n  clear(&b)\n  b.v';
    const reassigned = codes(cleared.replace('  clear(&b)\n', '  b = id(none)\n'));
    expect(reassigned).not.toEqual([]);
    expect(codes(cleared)).toEqual(reassigned);
  });

  it('&x before overloads of both its views takes the narrowed one', async () => {
    const overloaded =
      'struct Box:\n  v: Int\nfn put(b: &Box):\n  b.v += 1\nfn put(b: &Box?):\n  b = none\nfn id(b: Box?) -> Box?:\n  b';
    const body = 'let b = id(Box{v: 1})\nif b != none:\n  put(&b)\n  return `${b.v}`\n"n"';
    expect(await gives(body, overloaded)).toBe('2');
  });

  it('&x to its declared type leaves it unknown right after the call', () => {
    expect(
      codes(
        'fn clr(x: &Int?):\n  x = none\nfn f(c: Int?) -> Int:\n  let x = c\n  if x != none:\n    clr(&x)\n    return x + 1\n  0',
      ),
    ).toEqual([operatorTypes]);
  });

  it("a method its declared type's receiver takes is called on it whole", async () => {
    const declarations =
      'struct Box:\n  v: Int\nfn reset(self: &Box?):\n  self = none\nfn id(b: Box?) -> Box?:\n  b';
    const body = 'let b = id(Box{v: 1})\nif b != none:\n  b.reset()\n`${b == none}`';
    expect(await gives(body, declarations)).toBe('true');
  });
});
