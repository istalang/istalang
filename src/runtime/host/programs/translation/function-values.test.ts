/**
 * A function value a snapshot holds, going on in another program (translation.test.ts): found by its
 * own instance's key, an entry's or a dictionary's, whatever the instances sharing its entry became
 * and whatever else declares a function of its name.
 */

import { describe, expect, it } from 'vitest';

import { answered, built, call, upgraded } from './translation.test-kit.ts';

describe('a function value going on in another program', () => {
  it('finds a function value by its own instance, whatever became of the others it folded with', async () => {
    // Its code reads nothing of `T`, so its instances run one entry, alike but for their keys.
    const holding = [
      'fn holding<T>(items: Array<T>) -> fn() -> Int:',
      '  fn held() -> Int:',
      '    const kept = items',
      '    3',
      '  held',
      'ista const numbers = holding([1, 2, 3])',
      'ista fn count() -> Int: numbers()',
    ];
    const words = ['ista const words = holding(["a"])', 'ista fn say() -> Int: words()'];
    const { program } = await upgraded(built(...holding, ...words), built(...holding), (older) =>
      answered(older, 'count()'),
    );
    expect(await answered(program, 'count()')).toBe(3n);
  });

  it.each([
    ['are gone', true],
    ['have joined', false],
  ])("resumes a put waiting on a slot once another slot's instances %s", async (_, drops) => {
    // The waiting put's future holds the prelude's `_keeping<Int>` closure; one of the two programs
    // has a `_keeping<String>` too, sharing its entry, and the other never makes one.
    const numbers = [
      'ista const numbers = Slot.create<Int>()',
      'ista async fn fill() -> Int:',
      '  await numbers.put(1)',
      '  await numbers.put(2)',
      '  7',
      'ista async fn drain() -> Int: await numbers.take()',
    ];
    const words = [
      'ista const words = Slot.create<String>()',
      'ista async fn say() -> Int:',
      '  await words.put("a")',
      '  await words.put("b")',
      '  0',
    ];
    const [older, newer] = drops
      ? [built(...numbers, ...words), built(...numbers)]
      : [built(...numbers), built(...numbers, ...words)];
    const { program } = await upgraded(older, newer, (each) =>
      each.activate('case', { call: call('fill', 'fill()') }),
    );
    const { answers } = await program.activate('case', { call: call('drain', 'drain()') });
    expect(answers).toContainEqual({ call: 'drain', kind: 'returned', value: 1n });
    expect(answers).toContainEqual({ call: 'fill', kind: 'returned', value: 7n });
  });

  it("finds a local function of a field's default, whatever else declares one of its name", async () => {
    // Keyed from its field (checker/rules/durable-keys), as a local function anywhere else.
    const maker = [
      'struct Maker:',
      '  make: fn() -> Int = if true:',
      '    fn made() -> Int: 5',
      '    made',
      '  else:',
      '    fn(): 0',
      'ista const kept = Maker{}.make',
      'ista fn read() -> Int: kept()',
    ];
    const newer = built(
      'struct Other:',
      '  make: fn() -> Int = if true:',
      '    fn made() -> Int: 6',
      '    made',
      '  else:',
      '    fn(): 0',
      'fn made() -> Int: 7',
      ...maker,
      'ista fn other() -> Int: Other{}.make() + made()',
    );
    const { program } = await upgraded(built(...maker), newer, (older) =>
      answered(older, 'read()'),
    );
    expect(await answered(program, 'read()')).toBe(5n);
    expect(await answered(program, 'other()')).toBe(13n);
  });
});
