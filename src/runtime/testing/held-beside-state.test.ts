/**
 * A value read out of state and the test build agree (§7.2): the value is a second holder of what
 * the state still holds, so a write through the state that follows copies with no `clone` written,
 * which a test build fails. The checker asks for the `clone` at the read (5230) however the value
 * was read: by a function value, through a closure of the function given one, out of a handle a
 * struct holds. Each case is both programs, so a read the checker stops seeing shows here as the
 * pair disagreeing, not as a panic in somebody's test. Reads it still misses are pinned `it.fails`.
 */

import { describe, expect, it } from 'vitest';
import { outcomesOf, testDefinitionOf, testModule } from '../../../test/main-runs.test-kit.ts';
import { reportsOfDefinition } from './testing.test-kit.ts';

const declarations = `
struct Order { lines: Array<Int> }
shared struct Box { order: Order }
struct Wrapped { box: Box }
struct Deep { w: Wrapped }
struct Reader { read: fn() -> Order }
shared struct Readers { read: fn() -> Order }
shared struct Hook { run: fn() -> Unit }
trait Gives { fn give(self: Self) -> Order }
struct Giver { box: Box }
fn give(self: Giver) -> Order: self.box->order

fn hookOn(b: Box) -> Hook: new Hook{run: fn(): b->order.lines.push(9)}
fn maker(b: Box) -> fn() -> Order: fn(): b->order
fn call<T>(body: fn() -> T) -> T: body()
fn nested<T>(body: fn() -> T) -> T:
  const run = fn(): body()
  run()
fn nestedTwice<T>(body: fn() -> T) -> T:
  const run = fn(): nested(fn(): body())
  run()
fn throughAStruct(body: fn() -> Order) -> Order:
  const r = Reader{read: fn(): body()}
  (r.read)()
fn throughAnArray(body: fn() -> Order) -> Order:
  const fns = [fn(): body()]
  fns[0]()
fn readOf(r: Reader) -> Order: (r.read)()
fn applyTo(f: fn(Wrapped) -> Array<Int>, w: Wrapped) -> Array<Int>: f(w)
fn ofDeep(d: Deep) -> Order: d.w.box->order
fn ofBoxes(bs: Array<Box>) -> Order: bs[0]->order
fn ofTuple(t: (Box, Int)) -> Order: t.0->order
fn linesOf(w: Wrapped) -> Array<Int>: w.box->order.lines
fn giveOf<G: Gives>(g: G) -> Order: g.give()
fn giveAny(g: any(Gives)) -> Order: g.give()
`;

const heldBeside = /error 5230/u;

/** A test module whose one test runs `body`, each line of it a statement, on a box `b`. */
function running(body: string): string {
  const indented = `const b = new Box{order: Order{lines: [1]}}\n${body}`.replaceAll(/^/gmu, '  ');
  return testModule(`${declarations}
fn written():
${indented}

@Suite{"held"}
fn suite() -> Array<Test>: [test("beside", written)]
`);
}

/** A body reading a value out of `b`'s state as `read` writes it, then writing through the state. */
type Reading = (read: (text: string) => string) => string;

/** A read of an order, then a write through the state it was read out of. */
const order =
  (reading: string, before = ''): Reading =>
  (read) =>
    `${before}const o = ${read(reading)}\nb->order.lines.push(3)\nassertEq(o.lines.length(), 1)`;

/** A read of an order, then a stored callback writing through the state it was read out of. */
const hooked =
  (reading: string): Reading =>
  (read) =>
    `const h = hookOn(b)\nconst o = ${read(reading)}\n(h->run)()\nassertEq(o.lines.length(), 1)`;

/** By how the value was read out of the state. */
const reads: readonly (readonly [string, Reading])[] = [
  ['a closure made there', order('read()', 'const read = fn(): b->order\n')],
  ['a closure passed to a call', order('call(fn(): b->order)')],
  [
    'a closure a struct holds',
    order('(reader.read)()', 'const reader = Reader{read: fn(): b->order}\n'),
  ],
  ['a closure a tuple holds', order('(t.0)()', 'const t = (fn(): b->order, 1)\n')],
  [
    'a closure given to another variable',
    order('again()', 'const read = fn(): b->order\nconst again = read\n'),
  ],
  [
    'a closure calling a closure',
    order('outer()', 'const read = fn(): b->order\nconst outer = fn(): read()\n'),
  ],
  ['a closure taking the handle', order('read(b)', 'const read = fn(x: Box): x->order\n')],
  ['a closure a call runs once an item', order('[1].map(fn _: b->order)[0]')],
  ['a function calling what it was given in a closure of its own', order('nested(fn(): b->order)')],
  ['the same, two closures deep', order('nestedTwice(fn(): b->order)')],
  ['the same, the closure held in a struct', order('throughAStruct(fn(): b->order)')],
  [
    'a named function as a value',
    (read) =>
      `const f = linesOf\nconst ls = ${read('f(Wrapped{box: b})')}\nb->order.lines.push(3)\nassertEq(ls.length(), 1)`,
  ],
  [
    'a named function given to a call',
    (read) =>
      `const ls = ${read('applyTo(linesOf, Wrapped{box: b})')}\nb->order.lines.push(3)\nassertEq(ls.length(), 1)`,
  ],
  ['a handle in a struct in a struct', hooked('ofDeep(Deep{w: Wrapped{box: b}})')],
  ['a handle in an array', hooked('ofBoxes([b])')],
  ['a handle in a tuple', hooked('ofTuple((b, 1))')],
  ['a method of a struct holding the handle', hooked('Giver{box: b}.give()')],
  ['a witness of a struct holding the handle', hooked('giveOf(Giver{box: b})')],
  ['a field of a struct holding the handle, read in place', hooked('Wrapped{box: b}.box->order')],
];

/**
 * Reads the rule still misses (todo-backlog P11's QA report): each checks clean and fails its
 * write in a test build. Common to the first group: the function value called is no closure the
 * calling body made and named, so what it runs isn't known there.
 */
const missed: readonly (readonly [string, Reading])[] = [
  ['a closure a call returned', order('maker(b)()')],
  ['a closure a call returned, named', order('read()', 'const read = maker(b)\n')],
  ['a closure an array holds', order('fns[0]()', 'const fns = [fn(): b->order]\n')],
  ['a closure a map holds', order('m["k"]()', 'const m = ["k": fn(): b->order]\n')],
  [
    'a closure a struct in an array holds',
    order('(rs[0].read)()', 'const rs = [Reader{read: fn(): b->order}]\n'),
  ],
  [
    "a closure a handle's state holds",
    order('(rs->read)()', 'const rs = new Readers{read: fn(): b->order}\n'),
  ],
  [
    'a closure one of two branches made',
    order('read()', 'const read = if true: fn(): b->order else: fn(): Order{lines: []}\n'),
  ],
  [
    'a closure the function was given',
    (read) =>
      `fn readThen(x: Box, given: fn() -> Order) -> Int:\n  const o = ${read('given()')}\n  x->order.lines.push(3)\n  o.lines.length()\nassertEq(readThen(b, fn(): b->order), 1)`,
  ],
  ['a closure in a struct a call was given', order('readOf(Reader{read: fn(): b->order})')],
  [
    'a function calling what it was given in a closure an array holds',
    order('throughAnArray(fn(): b->order)'),
  ],
  [
    'a named function an array holds',
    (read) =>
      `const fs = [linesOf]\nconst ls = ${read('fs[0](Wrapped{box: b})')}\nb->order.lines.push(3)\nassertEq(ls.length(), 1)`,
  ],
  ['a witness called through any', order('g.give()', 'const g: any(Gives) = Giver{box: b}\n')],
  ['a witness called through any, in a call', hooked('giveAny(Giver{box: b})')],
];

const kept = (text: string) => text;
const cloned = (text: string) => `clone(${text})`;
const copied = /^held › beside: failed: A write copied an array another holder shares/u;

describe('a value read out of state, the state written through after', () => {
  it.each(reads)('is refused at the read: %s', (_, reading) => {
    expect(() => testDefinitionOf(running(reading(kept)))).toThrow(heldBeside);
  });

  it.each(reads)('runs in a test build once the read is a clone: %s', async (_, reading) => {
    const built = testDefinitionOf(running(reading(cloned)));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['held › beside: passed']);
  });
});

describe('a value read out of state by a read the rule misses', () => {
  it.fails.each(missed)('is refused at the read: %s', (_, reading) => {
    expect(() => testDefinitionOf(running(reading(kept)))).toThrow(heldBeside);
  });

  it.each(missed)('fails its write in a test build, no clone written: %s', async (_, reading) => {
    const built = testDefinitionOf(running(reading(kept)));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual([expect.stringMatching(copied)]);
  });

  it.each(missed)('runs in a test build once the read is a clone: %s', async (_, reading) => {
    const built = testDefinitionOf(running(reading(cloned)));
    expect(outcomesOf(await reportsOfDefinition(built))).toEqual(['held › beside: passed']);
  });
});
