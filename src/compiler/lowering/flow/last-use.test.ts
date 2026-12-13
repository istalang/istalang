/**
 * Letting go at a last use (proposal 25B, rule 3): a variable whose type reaches no disposable lets
 * go once nothing reads it again, so a write after it, on another holder of its value or through a
 * `mut` parameter it was handed to, changes that value in place; one that may reach a disposable
 * holds to its block's end (§16). Each case counts the copies its writes make.
 */

import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { decodeJson } from '../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../compile.test-kit.ts';

/** What `main` gives, run counted, and how many nodes its writes copied. */
async function ranCounting(
  main: string,
): Promise<{ readonly gives: unknown; readonly copies: number }> {
  let copies = 0;
  const writes = {
    copiesEveryWrite: false,
    audits: true,
    copied: () => {
      copies += 1;
    },
  };
  const state = await startToEnd(testRuntime({ writes }), compiledEncoded(main));
  return { gives: state.kind === 'finished' ? decodeJson(state.outcome) : state, copies };
}

describe('a variable at its last use', () => {
  it('leaves its value to another holder, which changes it in place', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
live async fn main() -> Array<Int>:
  let a = [1, 2]
  let b = a
  b.push(3)
  b
`);
    expect({ gives, copies }).toEqual({ gives: [1, 2, 3], copies: 0 });
  });

  it('still holds its value where it is read after the write, which copies', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
live async fn main() -> Array<Int>:
  let a = [1, 2]
  let b = clone(a)
  b.push(3)
  [...a, ...b]
`);
    expect({ gives, copies }).toEqual({ gives: [1, 2, 1, 2, 3], copies: 1 });
  });

  it('hands its value to a mut parameter, reassigned from the call', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn grown(mut xs: Array<Int>, x: Int) -> Array<Int>:
  xs.push(x)
  xs

live async fn main() -> Array<Int>:
  let xs = [1]
  xs = grown(xs, 2)
  xs = grown(xs, 3)
  xs
`);
    expect({ gives, copies }).toEqual({ gives: [1, 2, 3], copies: 0 });
  });

  it('hands a reduce accumulator to each call of its callback', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn folded<T, A>(items: Array<T>, mut initial: A, f: fn(mut A, T) -> A) -> A:
  let result = initial
  for item in items: result = f(result, item)
  result

live async fn main() -> Array<Int>:
  folded([1, 2, 3], [], fn(mut acc, item): { acc.push(item * 10); acc })
`);
    expect({ gives, copies }).toEqual({ gives: [10, 20, 30], copies: 0 });
  });

  it('keeps a value the caller reads after handing it to a mut parameter', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn grown(mut xs: Array<Int>, x: Int) -> Array<Int>:
  xs.push(x)
  xs

live async fn main() -> Array<Int>:
  const xs = [1]
  const ys = grown(xs, 2)
  [...xs, ...ys]
`);
    expect({ gives, copies }).toEqual({ gives: [1, 1, 2], copies: 1 });
  });

  it('that may reach a disposable hands it only to a receiver let go of no earlier', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn grown(mut fs: Array<fn() -> Int>, x: Int) -> Array<fn() -> Int>:
  fs.push(fn(): x)
  fs

live async fn main() -> Array<Int>:
  let fs: Array<fn() -> Int> = []
  fs = grown(fs, 1)
  let more = fs
  more.push(fn(): 2)
  more.map(fn(f): f())
`);
    expect({ gives, copies }).toEqual({ gives: [1, 2], copies: 0 });
  });

  it('that may reach a disposable hands it to a variable of an enclosing block', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn gathered(nested: Bool) -> Array<Int>:
  if nested:
    let out: Array<fn() -> Int> = []
    if nested:
      let fs: Array<fn() -> Int> = [fn(): 1]
      out = fs
    out.push(fn(): 2)
    return out.map(fn(f): f())
  []

live async fn main() -> Array<Int>:
  gathered(true)
`);
    expect({ gives, copies }).toEqual({ gives: [1, 2], copies: 0 });
  });
});

describe('a held read at its last use', () => {
  it('lets go of its copy, so a write after it on the same value changes it in place', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn grown(xs: &Array<Int>):
  const n = xs.length()
  xs.push(n)

live async fn main() -> Array<Int>:
  let xs = [7]
  grown(&xs)
  grown(&xs)
  xs
`);
    expect({ gives, copies }).toEqual({ gives: [7, 1, 2], copies: 0 });
  });

  it('lets go before a later write of the same statement', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
fn grown(xs: &Array<Int>):
  xs.push(xs.length())

live async fn main() -> Array<Int>:
  let xs = [7]
  grown(&xs)
  xs
`);
    expect({ gives, copies }).toEqual({ gives: [7, 1], copies: 0 });
  });

  it('in a header lets go before the body writes, as pop tests the length first', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives, copies } = await ranCounting(`
live async fn main() -> Array<Int?>:
  let xs = [1, 2, 3]
  const last = xs.pop()
  const before = xs.pop()
  [last, before, xs.pop(), xs.pop()]
`);
    expect({ gives, copies }).toEqual({ gives: [3, 2, 1, null], copies: 0 });
  });

  it('that may reach a disposable lets go at its statement end, as §16 releases temporaries', {
    timeout: slowTestTimeout,
  }, async () => {
    const { gives } = await ranCounting(`
shared struct Lease:
  name: String
  log: Shared<Array<String>>

fn dispose(self: Lease):
  self->log->value.push("disposed " + self->name)

fn swapped(l: &Lease, log: Shared<Array<String>>) -> Int:
  l = new Lease{name: "second", log}
  1

fn size(l: Lease, n: Int) -> Int: n

fn noted(log: Shared<Array<String>>, text: String):
  log->value.push(text)

live async fn main() -> Array<String>:
  const log = new Shared<Array<String>>{value: []}
  if true:
    let l = new Lease{name: "first", log}
    const n = size(l, swapped(&l, log))
    noted(log, "mid")
  noted(log, "after")
  log->value
`);
    expect(gives).toEqual(['disposed first', 'mid', 'disposed second', 'after']);
  });
});
