import { describe, expect, it } from 'vitest';
import { idOf } from '../../../src/compiler/program/program.test-kit.ts';
import type { Program } from '../../../src/compiler/program/program.ts';
import { programRunning } from '../../main-runs.test-kit.ts';
import { batchOf } from './batch.ts';

/** A whole program whose `main` gives `value`. */
function giving(value: number): string {
  return `${programRunning('Int', String(value))}\n`;
}

/** A test module of one suite titled `title`, holding `tests`. */
function suite(title: string, tests: string): string {
  return [
    "import Suite, Test, test, failing, assertEq from '/std/testing'",
    `@Suite{"${title}"}`,
    `fn tests() -> Array<Test>: [${tests}]`,
  ].join('\n');
}

describe('a batch of whole programs', () => {
  it('runs each program’s main from the one build', async () => {
    const batch = batchOf({ one: giving(1), two: giving(2) });
    expect((await batch.observe('one')).ending).toEqual({ outcome: '1' });
    expect((await batch.observe('two')).ending).toEqual({ outcome: '2' });
  });

  it('compiles every case into one Definition, each started by its own key', () => {
    const batch = batchOf({ one: giving(1), two: giving(2) });
    const [one, two] = [batch.compiled('one'), batch.compiled('two')];
    expect(two.definition).toBe(one.definition);
    expect(two.program).toBe(one.program);
    expect([one.start.key, two.start.key]).toEqual(['/pkg/one.main()', '/pkg/two.main()']);
  });

  it('prepares every case’s module, on a program of its own, before compiling', () => {
    const batch = batchOf({ one: giving(1), two: giving(2) });
    const prepared: string[] = [];
    const compiled = batch.compiled('one', (_, module) => {
      prepared.push(module);
    });
    expect(prepared).toEqual(['/pkg/one', '/pkg/two']);
    expect(compiled.program).not.toBe(batch.compiled('one').program);
  });

  it('compiles a case alone when a case beside it doesn’t build, naming that case', () => {
    const batch = batchOf({ good: giving(3), broken: `${giving(4)}fn bad(): nope\n` });
    expect(batch.compiled('good').definition.starts.map(({ key }) => key)).toContain(
      '/pkg/good.main()',
    );
    expect(() => batch.compiled('broken')).toThrow("broken can't be built:");
  });

  it('builds a program alone when a case beside it doesn’t build, naming that case', async () => {
    const batch = batchOf({ good: giving(3), broken: `${giving(4)}fn bad(): nope\n` });
    expect((await batch.observe('good')).ending).toEqual({ outcome: '3' });
    await expect(batch.observe('broken')).rejects.toThrow("broken can't be built:");
  });
});

describe('a batch of suites', () => {
  it('gives each report to the module declaring its suite, whatever the suites are titled', async () => {
    const batch = batchOf({
      'first.test.ista': suite('same', 'test("a", fn(): assertEq(1, 1))'),
      'second.test.ista': suite('same', 'test("b", fn(): assertEq(1, 2))'),
    });
    const byCase = await batch.tests();
    expect(byCase.get('first.test.ista')?.map(({ outcome }) => outcome.kind)).toEqual(['passed']);
    expect(byCase.get('second.test.ista')?.map(({ outcome }) => outcome.kind)).toEqual(['failed']);
  });

  it('passes a test marked failing while it fails, and fails it once it passes', async () => {
    const tests = [
      'failing("B1: one is two", test("fails", fn(): assertEq(1, 2)))',
      'failing("B2: fixed", test("passes", fn(): assertEq(1, 1)))',
    ].join(', ');
    const [fails, passes] =
      (await batchOf({ 'm.test.ista': suite('s', tests) }).tests()).get('m.test.ista') ?? [];
    expect(fails?.outcome).toMatchObject({ kind: 'failing', reason: 'B1: one is two' });
    expect(passes?.outcome).toMatchObject({
      kind: 'failed',
      message: 'It passes, though marked failing (B2: fixed): remove the mark.',
    });
  });

  it('marks every test of a group failing, a test’s own reason outranking its group’s (§18)', async () => {
    const tests = [
      'failing("group", group("g", [test("a", fn(): assertEq(1, 2)), failing("own", test("b", fn(): assertEq(1, 2)))]))',
    ].join(', ');
    const header = "import Suite, Test, test, group, failing, assertEq from '/std/testing'";
    const text = [header, '@Suite{"s"}', `fn tests() -> Array<Test>: [${tests}]`].join('\n');
    const reports = (await batchOf({ 'm.test.ista': text }).tests()).get('m.test.ista') ?? [];
    expect(reports.map(({ outcome }) => outcome)).toMatchObject([
      { kind: 'failing', reason: 'group' },
      { kind: 'failing', reason: 'own' },
    ]);
  });

  it('reports a module whose suites don’t build alone, naming it', async () => {
    const batch = batchOf({
      'good.test.ista': suite('g', 'test("a", fn(): assertEq(1, 1))'),
      'bad.test.ista': suite('b', 'test("a", fn(): nope())'),
    });
    const byCase = await batch.tests();
    expect(byCase.get('good.test.ista')?.map(({ outcome }) => outcome.kind)).toEqual(['passed']);
    expect(byCase.get('bad.test.ista')?.[0]?.outcome).toMatchObject({
      kind: 'failed',
      message: expect.stringContaining("bad.test.ista can't be built:"),
    });
  });
});

describe('a batch a toolchain crash stops', () => {
  /** A `prepare` crashing on the module `name`, as a checker's broken invariant throws. */
  const crashingOn =
    (name: string) =>
    (_program: Program, module: string): void => {
      if (module.endsWith(name)) {
        throw new Error('crash');
      }
    };
  /** A `prepare` crashing only on a program holding both `first` and `second`. */
  const crashingTogether =
    (first: string, second: string) =>
    (program: Program): void => {
      if (program.modules.has(idOf(first)) && program.modules.has(idOf(second))) {
        throw new Error('crash');
      }
    };
  const files = { 'fine.ista': giving(1), 'crashing.ista': giving(2) };

  it('compiles and checks each other case alone, the crashing one failing by itself', () => {
    const batch = batchOf(files);
    const crash = crashingOn('crashing');
    const starts = batch.compiled('fine.ista', crash).definition.starts.map(({ key }) => key);
    expect(starts).toContain('/pkg/fine.main()');
    expect(starts).not.toContain('/pkg/crashing.main()');
    expect(() => batch.compiled('crashing.ista', crash)).toThrow('crash');
    expect(batch.diagnostics('fine.ista', crash).diagnostics).toEqual([]);
    expect(() => batch.diagnostics('crashing.ista', crash)).toThrow('crash');
  });

  it('fails every case, naming the batch, where only the cases together crash', () => {
    const batch = batchOf(files);
    const crash = crashingTogether('fine.ista', 'crashing.ista');
    const together = 'The batch of 2 cases crashed, though no case alone does';
    for (const key of Object.keys(files)) {
      expect(() => batch.compiled(key, crash), key).toThrow(together);
      expect(() => batch.diagnostics(key, crash), key).toThrow(together);
    }
  });
});

describe('a batch whose case declares a transient', () => {
  it('keeps that case apart, as every async future of a program holds its transients (§16)', () => {
    const withTransient = `fn counted() -> Int:\n  transient let n = 0\n  n\n${giving(2)}`;
    const batch = batchOf({ 'plain.ista': giving(1), 'transient.ista': withTransient });
    const loaded = (key: string) => [...batch.compiled(key).program.modules.keys()];
    expect(loaded('plain.ista')).toContain('/pkg/plain');
    expect(loaded('plain.ista')).not.toContain('/pkg/transient');
    expect(loaded('transient.ista')).not.toContain('/pkg/plain');
  });

  it('keeps apart a case importing a module that declares one', () => {
    const helper = 'fn counted() -> Int:\n  transient let n = 0\n  n\n';
    const user = `import counted from './helper'\n${giving(2)}`;
    const batch = batchOf({ 'plain.ista': giving(1), 'user.ista': user, 'helper.ista': helper }, [
      'plain.ista',
      'user.ista',
    ]);
    expect([...batch.compiled('plain.ista').program.modules.keys()]).not.toContain('/pkg/helper');
  });
});
