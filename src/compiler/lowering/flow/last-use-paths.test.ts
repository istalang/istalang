/**
 * Letting go at a last use across control flow (proposal 25B, rule 3): a variable read on any later
 * path, in a loop's next turn, by a closure or after a branch joins is never let go early, so no
 * write changes a value something still reads. Each program gives what value semantics gives both
 * counted and copying on every write; where the write can only be in place, the copy count says so.
 */

import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { decodeJson } from '../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../compile.test-kit.ts';

/** What `main` gives and how many nodes its writes copied, in each of the two write modes. */
async function ranBothWays(main: string) {
  let copies = 0;
  const counted = {
    audits: true,
    copied: () => {
      copies += 1;
    },
  };
  const encoded = compiledEncoded(main);
  const run = async (options: NonNullable<Parameters<typeof testRuntime>[0]>) => {
    const state = await startToEnd(testRuntime(options), encoded);
    return state.kind === 'finished' ? decodeJson(state.outcome) : state;
  };
  const gives = await run({ holderTestMode: counted });
  const copyingGives = await run({ holderTestMode: { copiesEveryWrite: true } });
  return { gives, copyingGives, copies };
}

const cases: readonly {
  readonly name: string;
  readonly main: string;
  readonly gives: unknown;
}[] = [
  {
    name: 'a read in the next turn of a loop keeps the value',
    main: `
live async fn main() -> Array<Int>:
  let a = [1]
  let out: Array<Int> = []
  for i in [1, 2, 3]:
    let b = clone(a)
    b.push(i)
    out.push(b.length())
  out
`,
    gives: [2, 2, 2],
  },
  {
    name: 'a read on one branch only keeps it where that branch ran',
    main: `
live async fn main() -> Array<Int>:
  let a = [1, 2]
  let b = clone(a)
  b.push(3)
  if b.length() > 5:
    []
  else:
    a
`,
    gives: [1, 2],
  },
  {
    name: 'a read after a branch joins keeps it though one branch read it last',
    main: `
live async fn main() -> Array<Int>:
  let a = [1, 2]
  let flag = a.length() == 2
  let b = clone(a)
  if flag:
    b.push(9)
  [...a, ...b]
`,
    gives: [1, 2, 1, 2, 9],
  },
  {
    name: 'a closure capturing the variable keeps it past the last direct read',
    main: `
live async fn main() -> Array<Int>:
  let a = [1, 2]
  let read = fn(): a.length()
  let b = clone(a)
  b.push(3)
  [read(), b.length()]
`,
    gives: [2, 3],
  },
  {
    name: 'a write in a loop to a variable read after it does not touch the original',
    main: `
live async fn main() -> Array<Int>:
  let a = [0]
  let b = clone(a)
  for i in [1, 2]:
    b.push(i)
  [...a, ...b]
`,
    gives: [0, 0, 1, 2],
  },
  {
    name: 'a value handed to a mut parameter and read by the loop after keeps the original',
    main: `
fn grown(mut xs: Array<Int>, x: Int) -> Array<Int>:
  xs.push(x)
  xs

live async fn main() -> Array<Int>:
  let base = [1]
  let out: Array<Int> = []
  for i in [2, 3]:
    out = [...out, ...grown(base, i)]
  [...out, ...base]
`,
    gives: [1, 2, 1, 3, 1],
  },
  {
    name: 'a tuple part read after the whole is handed over keeps its value',
    main: `
live async fn main() -> Array<Int>:
  let pair = ([1], [2])
  let first = clone(pair.0)
  let moved = clone(pair)
  moved.0.push(5)
  first
`,
    gives: [1],
  },
];

describe('letting go at a last use, across control flow', () => {
  for (const { name, main, gives } of cases) {
    it(name, { timeout: slowTestTimeout }, async () => {
      const ran = await ranBothWays(main);
      expect(ran.gives).toEqual(gives);
      expect(ran.copyingGives).toEqual(gives);
    });
  }
});

/** Disposables: what may reach one lets go at its block's end, however its value was handed on. */
const disposing: readonly {
  readonly name: string;
  readonly main: string;
  readonly gives: string;
}[] = [
  {
    name: 'a handed-over lease is disposed once, at the end of the block holding it',
    main: `
fn note(log: Shared<Array<String>>, text: String):
  log->value.push(text)

shared struct Lease { log: Shared<Array<String>> }

fn dispose(self: Lease): note(self->log, "disposed")

live async fn main() -> String:
  const empty: Array<String> = []
  const log = new Shared{value: empty}
  if true:
    const a = new Lease{log}
    const b = a
    note(log, "used")
  note(log, "after")
  log->value.join(", ")
`,
    gives: 'used, disposed, after',
  },
  {
    name: 'a lease reassigned from a call on itself is disposed once',
    main: `
fn note(log: Shared<Array<String>>, text: String):
  log->value.push(text)

shared struct Lease { log: Shared<Array<String>> }

fn dispose(self: Lease): note(self->log, "disposed")

fn same(l: Lease) -> Lease: l

live async fn main() -> String:
  const empty: Array<String> = []
  const log = new Shared{value: empty}
  if true:
    let l = new Lease{log}
    l = same(l)
    note(log, "used")
  log->value.join(", ")
`,
    gives: 'used, disposed',
  },
];

/** The lease prelude the held-read disposal programs share. */
const leases = `
fn note(log: Shared<Array<String>>, text: String):
  log->value.push(text)

shared struct Lease { log: Shared<Array<String>>, name: String }

fn dispose(self: Lease): note(self->log, "disposed " + self->name)

fn swap(l: &Lease, log: Shared<Array<String>>, name: String) -> Int:
  l = new Lease{log, name}
  1

fn size(l: Lease, n: Int) -> Int: n
`;

/** A read of a disposable-reaching variable a later operand replaces is released at its statement's end (§16). */
const heldDisposables: readonly {
  readonly name: string;
  readonly main: string;
  readonly gives: string;
}[] = [
  {
    name: 'a replaced lease read earlier in the statement is disposed when the statement ends, in a loop turn',
    main: `
live async fn main() -> String:
  const empty: Array<String> = []
  const log = new Shared{value: empty}
  let l = new Lease{log, name: "first"}
  for i in [1, 2]:
    const n = size(l, swap(&l, log, "turn " + i))
    note(log, "after " + i)
  log->value.join(", ")
`,
    gives: 'disposed first, after 1, disposed turn 1, after 2',
  },
  {
    name: 'a replaced lease read on one branch only is disposed at the end of that statement',
    main: `
live async fn main() -> String:
  const empty: Array<String> = []
  const log = new Shared{value: empty}
  let l = new Lease{log, name: "first"}
  if log->value.length() == 0:
    const n = size(l, swap(&l, log, "second"))
    note(log, "branch")
  else:
    note(log, "other")
  note(log, "joined")
  log->value.join(", ")
`,
    gives: 'disposed first, branch, joined',
  },
];

describe('letting go at a last use, of a held read of what may reach a disposable', () => {
  for (const { name, main, gives } of heldDisposables) {
    it(name, { timeout: slowTestTimeout }, async () => {
      const ran = await ranBothWays(leases + main);
      expect(ran.gives).toEqual(gives);
      expect(ran.copyingGives).toEqual(gives);
    });
  }
});

describe('letting go at a last use, of what may reach a disposable', () => {
  for (const { name, main, gives } of disposing) {
    it(name, { timeout: slowTestTimeout }, async () => {
      const ran = await ranBothWays(main);
      expect(ran.gives).toEqual(gives);
      expect(ran.copyingGives).toEqual(gives);
    });
  }
});

/** Held reads: a read of a variable that a later operand changes keeps the value it read. */
const holding: readonly {
  readonly name: string;
  readonly main: string;
  readonly gives: unknown;
  readonly copies?: number;
}[] = [
  {
    name: 'a read an operand after it writes in place keeps the old value',
    main: `
fn grown(xs: &Array<Int>) -> Int:
  xs.push(9)
  xs.length()

live async fn main() -> Array<Int>:
  let xs = [1]
  let pair = ([...xs], grown(&xs))
  [...pair.0, pair.1, ...xs]
`,
    gives: [1, 2, 1, 9],
  },
  {
    name: 'a held read in a loop body keeps what each turn read',
    main: `
fn grown(xs: &Array<Int>) -> Int:
  xs.push(xs.length())
  xs.length()

live async fn main() -> Array<Int>:
  let xs = [0]
  let seen: Array<Int> = []
  for i in [1, 2, 3]:
    const before = xs.length()
    seen.push(before + grown(&xs) * 10)
  [...seen, ...xs]
`,
    gives: [21, 32, 43, 0, 1, 2, 3],
  },
  {
    name: 'a held read on one branch only, a write on the other',
    main: `
fn grown(xs: &Array<Int>) -> Int:
  xs.push(7)
  xs.length()

live async fn main() -> Array<Int>:
  let xs = [1, 2]
  let flag = xs.length() == 2
  let before = xs.length()
  let n = if flag: grown(&xs) else: 0
  [before, n, ...xs]
`,
    gives: [2, 3, 1, 2, 7],
  },
  {
    name: 'a held read of a map read after a write through a call',
    main: `
fn put(m: &Map<String, Int>) -> Int:
  m["b"] = 2
  m.keys().length()

live async fn main() -> Array<Int>:
  let m: Map<String, Int> = ["a": 1]
  const first = m.keys().length()
  const second = put(&m)
  [first, second, m.keys().length()]
`,
    gives: [1, 2, 2],
  },
];

describe('letting go at a last use, of a read holding its value', () => {
  for (const { name, main, gives } of holding) {
    it(name, { timeout: slowTestTimeout }, async () => {
      const ran = await ranBothWays(main);
      expect(ran.gives).toEqual(gives);
      expect(ran.copyingGives).toEqual(gives);
    });
  }
});

describe('letting go at a last use, where the write can only be in place', () => {
  it('reassigning from the variable itself in a loop copies nothing', {
    timeout: slowTestTimeout,
  }, async () => {
    const ran = await ranBothWays(`
fn grown(mut xs: Array<Int>, x: Int) -> Array<Int>:
  xs.push(x)
  xs

live async fn main() -> Array<Int>:
  let xs = [1]
  for i in [2, 3, 4]:
    xs = grown(xs, i)
  xs
`);
    expect({ gives: ran.gives, copyingGives: ran.copyingGives, copies: ran.copies }).toEqual({
      gives: [1, 2, 3, 4],
      copyingGives: [1, 2, 3, 4],
      copies: 0,
    });
  });
});
