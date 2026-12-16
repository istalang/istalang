/**
 * Callers' keys across edits of a program (§6.1): an edit that keeps a caller's name, its
 * parameters and, for a lambda, what tells it from its siblings keeps its key; renaming it, or a
 * sibling lambda of its type added beside it, re-keys it.
 */

import { describe, expect, it } from 'vitest';
import { programGives } from '../../../../../test/main-runs.test-kit.ts';

/** A caller's key as a program reads it: 16 lowercase hex digits. */
const sixteenHex = /^[0-9a-f]{16}$/u;

/**
 * The keys `remember` reads, called from `counter`, from a local function in `panel` and from a
 * lambda nested in it, in the program `program` declares beside them.
 */
async function keysOf(program: string): Promise<unknown> {
  return await programGives(`${program}
fn remember() -> String: __caller?.toString() ?? "none"

live async fn main() -> Array<String>: [counter(), ...panel()]
`);
}

const base = `
fn counter() -> String: remember()

fn panel() -> Array<String>:
  fn row(n: Int) -> Array<String>:
    const cell = fn() -> String: remember()
    [remember(), cell()]
  row(1)
`;

describe('callers keep their keys', () => {
  it('across lines above, formatting, comments, other functions and an overload beside', async () => {
    const keys = await keysOf(base);
    const edited = `
# A comment above everything.
fn unrelated() -> Int: 1

fn counter(n: Int) -> String: "overload"

fn counter() -> String:
  # the body reformatted
  remember(  )

fn panel() -> Array<String>:
  fn row(n: Int) -> Array<String>:
    const cell = fn() -> String:   remember()
    [remember(),   cell()]
  row(1)
`;
    expect(await keysOf(edited)).toEqual(keys);
  });
});

describe('callers take new keys', () => {
  it('when renamed', async () => {
    const [counter] = (await keysOf(base)) as string[];
    const renamed = `${base.replace('fn counter()', 'fn total()')}\nfn counter() -> String: total()`;
    const [total] = (await keysOf(renamed)) as string[];
    expect(total).not.toBe(counter);
  });

  it('a lambda, and what it holds, once a sibling of its type sits beside it', async () => {
    const [counter, row, cell] = (await keysOf(base)) as string[];
    const sibling = base.replace(
      '  row(1)',
      '  const other = fn(n: Int) -> Array<String>: [String(n)]\n  [...row(1), ...other(2)].slice(0, 2)',
    );
    const [counterAfter, rowAfter, cellAfter] = (await keysOf(sibling)) as string[];
    expect(counterAfter).toBe(counter);
    expect(rowAfter).not.toBe(row);
    expect(cellAfter).not.toBe(cell);
    expect(new Set([counterAfter, rowAfter, cellAfter]).size).toBe(3);
  });
});

/**
 * The keys `remember` reads from a method, a static, an overload taking a parameter, a lambda
 * apart from its sibling of the same type by its code, and one nested in it, in the program
 * `program` declares beside them.
 */
async function otherKeysOf(program: string): Promise<string[]> {
  return (await programGives(`${program}
struct Box { n: Int }
fn remember() -> String: __caller?.toString() ?? "none"
fn Box.build() -> String: remember()
fn render(self: Box) -> String: remember()
fn take(n: Int) -> String: remember()

fn lambdas() -> Array<String>:
  const first = fn(n: Int) -> String: remember()
  const second = fn(n: Int) -> String: {
    const inner = fn() -> String: remember()
    inner()
  }
  [first(1), second(1)]

live async fn main() -> Array<String>: [Box.build(), Box{1}.render(), take(1), ...lambdas()]
`)) as string[];
}

describe('callers of every other kind keep their keys', () => {
  it('a method, a static, an overload and lambdas apart by their code, across the same edits', async () => {
    const keys = await otherKeysOf('');
    expect(new Set(keys).size).toBe(5);
    const edited = `
# A comment above everything.
fn unrelated() -> Int: 1
fn take(text: String) -> String: text
fn Box.other() -> String: "another static"
fn render(self: Box, by: Int) -> String: "an overload"
`;
    expect(await otherKeysOf(edited)).toEqual(keys);
  });

  it('two lambdas alike in type and code have no key, the one apart from them keeps its own', async () => {
    const keys = await otherKeysOf('');
    const program = `struct Box { n: Int }
fn remember() -> String: __caller?.toString() ?? "none"

fn lambdas() -> Array<String>:
  const first = fn(n: Int) -> String: remember()
  const second = fn(n: Int) -> String: {
    const inner = fn() -> String: remember()
    inner()
  }
  const third = fn(n: Int) -> String: remember()
  [first(1), second(1), third(1)]

live async fn main() -> Array<String>: lambdas()
`;
    const [first, second, third] = (await programGives(program)) as string[];
    expect([first, third]).toEqual(['none', 'none']);
    expect(second).toMatch(sixteenHex);
    expect(keys).not.toContain('none');
  });
});

describe('a lambda a top-level constant holds', () => {
  it('is keyed from the constant, apart from the caller of the same call in a function', async () => {
    const [held, own] = (await programGives(`
const held = fn() -> String: remember()
fn remember() -> String: __caller?.toString() ?? "none"
live async fn main() -> Array<String>: [held(), remember()]
`)) as string[];
    expect(held).toMatch(sixteenHex);
    expect(own).toMatch(sixteenHex);
    expect(held).not.toBe(own);
  });
});

describe('a lambda keyed by its code', () => {
  /** The keys two lambdas of one type read, told apart by their code as `lambdas` writes them. */
  async function codeKeysOf(lambdas: string): Promise<unknown> {
    return await programGives(`fn remember() -> String: __caller?.toString() ?? "none"
${lambdas}
live async fn main() -> Array<String>: lambdas()
`);
  }

  it('keeps its key across a reformat and comments in its code', async () => {
    const keys = await codeKeysOf(`fn lambdas() -> Array<String>:
  const up = fn(n: Int) -> String: if n > 0: remember() else: "-"
  const down = fn(n: Int) -> String: if n < 0: remember() else: "-"
  [up(1), down(-1)]
`);
    const reformatted = await codeKeysOf(`fn lambdas() -> Array<String>:
  # the same two lambdas, laid out anew
  const up = fn(n: Int) -> String: if n>0:   remember()   else: "-"  # up
  const down = fn(n: Int) -> String:   if n  <  0: remember() else: "-"
  [up(1), down(-1)]
`);
    expect(new Set(keys as string[]).size).toBe(2);
    expect(reformatted).toEqual(keys);
  });
});
