/**
 * The guarantee end to end (proposal 25B, rules 2 and 3): a program the checker accepts never makes
 * a write copy an array or a map no `clone` caused, which a test build fails. Each program is a way
 * to hold a value twice that a demand has to catch; the checker either rejects it or the run, with
 * copy causes checked, finishes. The accepted ones are the demand's misses, caught by the runtime.
 */
import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { reportedErrorCodes } from '../../compiler/checker/check.test-kit.ts';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { startToEnd, testRuntime } from '../runtime.test-kit.ts';

const declarations = `import * as runtime from '/std/runtime'
struct Inner { items: Array<Int> = [] }
struct Pair { a: Array<Int> = [], b: Array<Int> = [] }
shared struct Hold { items: Array<Int> = [], more: Array<Int> = [], nested: Array<Array<Int>> = [] }
fn twoRoots() -> (Array<Array<Int>>, Array<Array<Int>>):
  const x = [1]
  let a = [[0]]
  let b = [[0]]
  a.push(x)
  b.push(x)
  (a, b)
fn keep(h: Hold, esc xs: Array<Int>): h->items = xs
fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn grow(h: Hold): h->items.push(1)
shared struct State { pair: Pair }
fn bump(x: &Int): x += 1
fn callIt(f: fn()): f()
shared struct Keep { f: fn() }
shared struct Bag { rows: Array<Array<Int>> = [] }
struct Opener { bag: Bag, open: fn(Array<Int>) = fn(key: Array<Int>): bag->rows.push(key) }
fn recorder<...A>(recorded: Shared<Array<A>>) -> fn(...A): fn(...args: A): recorded->value.push(args)
ista async fn lengthOf(xs: Array<Int>) -> Int: xs.length()
shared struct Res { log: Shared<Array<Int>> }
fn dispose(self: Res): self->log->value.push(1)
fn logged(r: Res) -> Int: r->log->value.length()
`;

/** How `body` (a `fn main() -> Int`'s body) fares: the checker's problems, or how its run ended. */
async function fares(body: string) {
  const text = `${declarations}live async fn main() -> Int:\n${body
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')}\n`;
  const errors = reportedErrorCodes(text);
  if (errors.length > 0) {
    return { rejected: errors };
  }
  const test = testRuntime({ holderTestMode: { checksCopyCauses: true } });
  const ended = await startToEnd(test, compiledEncoded(text));
  return { ended: ended.kind === 'finished' ? 'finished' : JSON.stringify(ended) };
}

const programs: Readonly<Record<string, string>> = {
  'the same array pushed twice in a loop':
    'const xs = [1]\nlet out: Array<Array<Int>> = []\nfor i in 0..3: out.push(xs)\nout[0].push(9)\nout[1].length()',
  'an array literal holding one value twice':
    'const xs = [1]\nlet both = [xs, xs]\nboth[0].push(2)\nboth[1].length()',
  'a struct holding one value in two fields':
    'const xs = [1]\nlet p = Pair{a: xs, b: xs}\np.a.push(2)\np.b.length()',
  'a map holding one value under two keys':
    'const xs = [1]\nlet m: Map<Int, Array<Int>> = [:]\nm[1] = xs\nm[2] = xs\nm[1].push(5)\nm[2].length()',
  'a handle field set from a live variable':
    'let xs = [1]\nconst h = new Hold{}\nh->items = xs\nxs.push(2)\nh->items.length()',
  'two handle fields set from one value':
    'const xs = [1]\nconst h = new Hold{}\nh->items = xs\nh->more = xs\nh->items.push(2)\nh->more.length()',
  'a variable taken from an element still in its array':
    'const rows = [[1], [2]]\nlet r = rows[0]\nr.push(3)\nrows[0].length()',
  'an element read out of an array written elsewhere too':
    'let rows = [[1], [2]]\nlet r = rows[0]\nr.push(3)\nrows.push([4])\nrows[0].length()',
  'an element read out, array only read':
    'const rows = [[1], [2]]\nlet r = rows[0]\nr.push(3)\nrows.length()',
  'an element found then written':
    'const rows = [[1], [2]]\nconst r = rows.find(fn x: x.length() > 0)\nlet c = r ?? []\nc.push(3)\nrows.length()',
  'a first element written':
    'const rows = [[1], [2]]\nlet c = rows[0]\nc.push(3)\nrows[1].length()',
  'a loop item changed while the array keeps it':
    'const rows = [[1], [2]]\nfor r in rows:\n  let c = r\n  c.push(3)\nrows[0].length()',
  'a branch value held beside its source':
    'let xs = [1]\nlet ys = if xs.length() > 0: xs else: [2]\nys.push(3)\nxs.length()',
  'an optional wrapping a live value':
    'let xs = [1]\nconst o: Array<Int>? = xs\nxs.push(2)\no?.length() ?? 0',
  'a closure capturing a value then written':
    'let xs = [1]\nconst f = fn() -> Array<Int>: xs\nxs.push(2)\nf().length()',
  'a tuple of one value twice': 'let xs = [1]\nlet (a, b) = (xs, xs)\na.push(2)\nb.length()',
  'a value mapped into its own result':
    'const xs = [[1]]\nlet ys = xs.map(fn(x): xs)\nys[0].push([2])\nxs.length()',
  'a reassignment keeping the old holder':
    'let xs = [1]\nlet ys = xs\nys = [2]\nxs.push(3)\nys.length()',
  'a while loop carrying a copy forward':
    'let cur = [1]\nlet i = 0\nwhile i < 3:\n  let next = cur\n  next.push(i)\n  cur = next\n  i += 1\ncur.length()',
  'a nested struct field read out and written':
    'const p = Pair{a: [1], b: [2]}\nlet a = p.a\na.push(3)\np.a.length()',
  'a struct kept in a handle then its array written':
    'let i = Inner{items: [1]}\nconst h = new Hold{}\nh->items = i.items\ni.items.push(2)\nh->items.length()',
  'two pushes of one value into a handle field':
    'const o = [1]\nconst h = new Hold{}\nh->nested.push(o)\nh->nested.push(o)\nh->nested[0].push(2)\nh->nested.length()',
  'an element read into a handle then written through the array':
    'let rows = [[1], [2]]\nconst h = new Hold{}\nh->items = rows[0]\nrows[0].push(3)\nh->items.length()',
  'a field of a struct returned beside the struct':
    'let p = Pair{a: [1], b: [2]}\nconst q = p.a\nconst h = new Hold{}\nh->items = q\np.a.push(2)\nh->items.length()',
  'an element of a map read out then written':
    'const m: Map<Int, Array<Int>> = [1: [1]]\nlet c = m[1] ?? []\nc.push(3)\nm.length()',
  'a tuple element read out then written':
    'const t = ([1], [2])\nlet c = t.0\nc.push(3)\nt.1.length()',
  'an element pushed into two arrays':
    'const x = [1]\nlet a = [[0]]\nlet b = [[0]]\na.push(x)\nb.push(x)\na[1].push(5)\nb[1].length()',
  'a struct field read through a pattern then written':
    'const p = Pair{a: [1], b: [2]}\nconst Pair{a, b} = p\nlet c = a\nc.push(3)\np.a.length()',
  'one value leaving a call in two results':
    'let (a, b) = twoRoots()\nb.push([2])\na[1].push(5)\nb.length()',
  'a part made apart by its callee, read out while the result holds it':
    'let r = pair([1])\nlet b = r.1\nb.push(2)\nr.1.length()',
  'a part made apart by its callee, read out by a pattern':
    'let r = pair([1])\nlet (a, b) = r\nb.push(2)\nr.1.length()',
  'a part made apart by its callee, written in place while read out':
    'let r = pair([1])\nlet b = r.1\nr.1.push(2)\nb.length()',
  'a part made apart by its callee, put in an array then written':
    'let r = pair([1])\nlet rows = [r.1]\nrows[0].push(2)\nr.1.length()',
  'a handle field read out, then changed in place by a call':
    'const h = new Hold{}\nconst items = h->items\ngrow(h)\nitems.length()',
  'a callee keeping an argument in a handle':
    'const h = new Hold{}\nlet xs = [1]\nkeep(h, xs)\nxs.push(2)\nh->items.length()',
  'a handle made of a live variable, its field then written':
    'let xs = [1]\nconst h = new Hold{items: xs}\nh->items.push(2)\nxs.length()',
  'an element of a handle field lent while a variable shares the field':
    'let xs = [1]\nconst h = new Hold{items: xs}\nbump(&h->items[0])\nxs.length()',
  'an element of a handle field part lent while a variable shares the part':
    'let p = Pair{a: [1]}\nconst s = new State{pair: p}\nbump(&s->pair.a[0])\np.a.length()',
  'a closure writing a captured variable, called while another holds its value':
    'let xs = [1]\nconst f = fn(): xs.push(2)\nconst kept = xs\nf()\nkept.length()',
  'a closure writing a captured variable, passed to a call running it':
    'let xs = [1]\nconst kept = xs\ncallIt(fn(): xs.push(2))\nkept.length()',
  'a closure writing a captured variable, kept in a handle and called from it':
    'let xs = [1]\nconst k = new Keep{f: fn(): xs.push(2)}\nconst kept = xs\nconst g = k->f\ng()\nkept.length()',
  "a struct field's default lambda keeping its parameter":
    'let xs = [1]\nconst o = Opener{bag: new Bag{}}\n(o.open)(xs)\nxs.push(2)\no.bag->rows.length()',
  'a function keeping the pack its arguments came in':
    'const r = new Shared<Array<(Array<Int>,)>>{value: []}\nconst record = recorder<(Array<Int>,)>(r)\nlet xs = [1]\nrecord(xs)\nxs.push(2)\nr->value.length()',
  'an array sent into a context, written after by its sender':
    'const rt = await runtime.Runtime.open(runtime.hostStore())\nlet xs = [1]\nconst sent = xs\n_ = await rt.call("ctx") lengthOf(sent)\nxs.push(2)\nxs.length()',
  'a function value made of nothing disposable let go beside a read of state':
    'const log = new Shared<Array<Int>>{value: []}\nconst widened: fn(Res) -> Int? = logged\n_ = widened(new Res{log})\nconst seen = log->value\nseen.length()',
  'a deferred write to a captured variable held at block end':
    'let xs = [1]\nconst kept = {\n  const cleanup = onExit(fn(): xs.push(2))\n  xs\n}\nkept.length() + xs.length()',
};

describe('a program the checker accepts', () => {
  for (const [name, body] of Object.entries(programs)) {
    it(`never makes an uncaused copy: ${name}`, { timeout: longTestTimeout }, async () => {
      const outcome = await fares(body);
      // Either the checker asks for a `clone`, or the test build finds no uncaused copy.
      expect('rejected' in outcome ? 'rejected' : outcome.ended).not.toContain('panicked');
    });
  }
});
