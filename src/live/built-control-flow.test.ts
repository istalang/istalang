/**
 * Control and register release in a built module (bundle-shrink plan.md § P7): a jump to the next
 * instruction is left out and a register is emptied only where it holds a counted value, so every
 * shape of control (loops with `break`/`continue`/labels, `if` chains, `match` with a default, early
 * returns, a wait inside a loop, a panic unwinding through held values) must still reach the same
 * places, in a debug and a release build, as the program computes by hand here.
 */

import { expect, it } from 'vitest';
import { slowTestTimeout } from '../../test/timeouts.ts';
import { builtModule, releaseModule } from '../codegen/build/built-module.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';

const source = [
  'struct Item { name: String, qty: Int }',
  'enum Kind { A, B(n: Int), C(n: Int, m: Int) }',
  'extern live async fn pause(n: Int) -> Int',
  'fn collatz(start: Int) -> Int:',
  '  let n = start',
  '  let steps = 0',
  '  while n != 1:',
  '    if n % 2 == 0:',
  '      n = div(n, 2)',
  '    else:',
  '      n = 3 * n + 1',
  '    steps = steps + 1',
  '  steps',
  'fn grid(limit: Int) -> Int:',
  '  let total = 0',
  '  outer: for i in 0..limit:',
  '    for j in 0..limit:',
  '      if j > i:',
  '        continue outer',
  '      if i + j > 7:',
  '        break outer',
  '      total = total + i * 10 + j',
  '  total',
  'fn grade(n: Int) -> String:',
  '  if n < 0:',
  '    return "neg"',
  '  elif n == 0:',
  '    return "zero"',
  '  elif n < 10:',
  '    "small"',
  '  elif n < 100:',
  '    "medium"',
  '  else:',
  '    "large"',
  'fn weigh(k: Kind) -> Int:',
  '  match k:',
  '    case Kind.A: 1',
  '    case Kind.B(n): n',
  '    case Kind.C(n, m) if n > m: n - m',
  '    case _: 100',
  'fn firstOver(items: Array<Item>, limit: Int) -> String:',
  '  for item in items:',
  '    if item.qty > limit:',
  '      return item.name',
  '  "none"',
  'fn joined(items: Array<Item>) -> String:',
  '  let out = ""',
  '  for item in items:',
  '    if item.qty == 0:',
  '      continue',
  '    out = out + item.name + String(item.qty) + ";"',
  '  out',
  'fn guarded(items: Array<Item>, at: Int) -> String:',
  '  const copy = items',
  '  const picked = copy[at]',
  '  picked.name',
  'live async fn main() -> Array<String>:',
  '  const items = [Item{name: "a", qty: 3}, Item{name: "b", qty: 0}, Item{name: "c", qty: 9}]',
  '  let waited = 0',
  '  for item in items:',
  '    if item.qty == 0:',
  '      continue',
  '    waited = waited + await pause(item.qty)',
  '  [',
  '    String(collatz(27)), String(grid(6)),',
  '    grade(-5), grade(0), grade(7), grade(50), grade(500),',
  '    String(weigh(Kind.A) + weigh(Kind.B(n: 4)) * 10 + weigh(Kind.C(n: 9, m: 2)) * 100 + weigh(Kind.C(n: 1, m: 2)) * 1000),',
  '    firstOver(items, 5), firstOver(items, 50), joined(items), String(waited),',
  '    guarded(items, 2),',
  '  ]',
  '',
].join('\n');

const { definition } = compiledEncoded(source);

/** The same computed here, for the program's outputs. */
function expectedOutputs(): string[] {
  const collatz = (start: number) => {
    let n = start;
    let steps = 0;
    while (n !== 1) {
      n = n % 2 === 0 ? n / 2 : 3 * n + 1;
      steps += 1;
    }
    return steps;
  };
  const grid = (limit: number) => {
    let total = 0;
    let stopped = false;
    for (let i = 0; i < limit && !stopped; i += 1) {
      for (let j = 0; j <= i && !stopped; j += 1) {
        stopped = i + j > 7;
        total += stopped ? 0 : i * 10 + j;
      }
    }
    return total;
  };
  return [
    String(collatz(27)),
    String(grid(6)),
    'neg',
    'zero',
    'small',
    'medium',
    'large',
    String(1 + 4 * 10 + 7 * 100 + 100 * 1000),
    'c',
    'none',
    'a3;c9;',
    '12',
    'c',
  ];
}

const externs = { '/pkg/main.pause(Int)': ([n]: readonly unknown[]) => Promise.resolve(n) };

/** What `main` finishes with in the module `text`. */
async function mainOf(text: string): Promise<unknown> {
  const ended = await (await builtProgram(text)).start({ externs });
  return ended.kind === 'finished' ? JSON.parse(ended.text) : ended;
}

it('reaches the same places from a debug and a release build as the program computes', {
  timeout: slowTestTimeout,
}, async () => {
  const debug = await mainOf(builtModule(definition));
  expect(debug).toEqual(expectedOutputs());
  expect(await mainOf(releaseModule(definition))).toEqual(debug);
});

const panicking = [
  'struct Item { name: String, qty: Int }',
  'fn pickAt(items: Array<Item>, at: Int) -> String:',
  '  const copy = items',
  '  for item in copy:',
  '    if item.qty > 5:',
  '      return copy[at].name',
  '  "small"',
  'live async fn main() -> String:',
  '  const items = [Item{name: "a", qty: 3}, Item{name: "c", qty: 9}]',
  '  `${pickAt(items, 1)}${pickAt(items, 7)}`',
  '',
].join('\n');

it('unwinds a panic through held values the same in a debug and a release build', {
  timeout: slowTestTimeout,
}, async () => {
  const outcome = async (text: string) => {
    const ended = await (await builtProgram(text)).start({});
    return { kind: ended.kind, message: 'message' in ended ? ended.message : undefined };
  };
  const { definition: broken } = compiledEncoded(panicking);
  const debug = await outcome(builtModule(broken));
  expect(debug.kind).toBe('panicked');
  expect(await outcome(releaseModule(broken))).toEqual(debug);
});
