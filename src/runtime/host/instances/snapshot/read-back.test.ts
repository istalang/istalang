/**
 * What a runtime refuses as it reads an instance back from its store (§14), before anything of it
 * resumes: a snapshot of a format version it doesn't know or of a shape no snapshot has, one naming
 * a Definition the store lacks or an object it doesn't hold, one whose execution's frame doesn't fit
 * its Definition, and an instance the store lacks.
 */

import { describe, expect, it } from 'vitest';
import { programRunning } from '../../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../../compiler/compile.test-kit.ts';
import { contentHash, defineBinaryFormat } from '../../../../definition/formats/binary-format.ts';
import { FormatError } from '../../../../definition/formats/format.ts';
import { keyedTablesOf } from '../../../../definition/run/program-identity.ts';
import { parkOf } from '../../../../definition/run/run-frames.ts';
import { frameOf } from '../../../../definition/run/run-tables.ts';
import { tables } from '../../../../definition/tables/index.ts';
import { Refusal } from '../../../refusal.ts';
import { startToEnd, testRuntime } from '../../../runtime.test-kit.ts';
import { type PersistedObject, type Snapshot, snapshotFormat } from './format.ts';

type PersistedExecution = Extract<PersistedObject, { readonly kind: 'execution' }>;

/** A program whose spawned instance `p/1` commits waiting on a timer. */
const waitingProgram = compiledEncoded(
  programRunning(
    'Int',
    ['_ = spawn child()', '0'].join('\n'),
    "from '/std/time' import * as time",
    'ista async fn child() -> Int:',
    '  await time.delay(10ms)',
    '  1',
  ),
);

/**
 * A runtime fresh on a store holding `p/1` committed waiting, its snapshot as `changed` makes it;
 * the runtime reads `p/1` back as it next touches it.
 */
async function readingBack(changed: (snapshot: Snapshot) => string) {
  const first = testRuntime();
  await startToEnd(first, waitingProgram, { instance: 'p' });
  const text = first.store.readSnapshot('p/1') ?? '';
  first.store.writeSnapshots(new Map([['p/1', changed(snapshotFormat.read(text))]]));
  return testRuntime({ store: first.store, clock: first.clock });
}

const written = (snapshot: Snapshot) => snapshotFormat.write(snapshot);

const versionAtEnd = /"version":\d+\}$/u;
const version99Refused = /version 99 is not supported/u;

describe('reading an instance back', () => {
  it('resumes a snapshot as it was written', async () => {
    const test = await readingBack(written);
    test.clock.set(10n);
    expect((await test.wake('p/1')).state).toMatchObject({ kind: 'finished' });
  });

  it('reads back a finished instance whose codec writes an outcome nesting 256 levels', async () => {
    const deepProgram = compiledEncoded(
      programRunning(
        'Int',
        ['_ = spawn deepest()', '0'].join('\n'),
        'struct Tree { children: Array<Tree> }',
        'ista async fn deepest() -> Tree:',
        '  let tree = Tree{children: []}',
        '  for _ in 0..127: tree = Tree{children: [tree]}',
        '  tree',
      ),
    );
    const first = testRuntime();
    await startToEnd(first, deepProgram, { instance: 'p' });
    expect(first.store.readSnapshot('p/1')).toContain('"encoded"');
    const second = testRuntime({ store: first.store, clock: first.clock });
    expect((await second.wake('p/1')).state).toMatchObject({ kind: 'finished' });
  });

  it("writes what its frame's park keeps, in its order, and no other register", async () => {
    const executions: PersistedExecution[] = [];
    await readingBack((snapshot) => {
      executions.push(
        ...snapshot.objects.filter((each): each is PersistedExecution => each.kind === 'execution'),
      );
      return written(snapshot);
    });
    expect(executions.length).toBeGreaterThan(0);
    for (const { function: index, parkedAt, registers } of executions) {
      const frame = frameOf(keyedTablesOf(waitingProgram).tables, index);
      const park = frame && parkOf(frame, parkedAt);
      expect(registers).toHaveLength(park?.keeps.length ?? -1);
      expect(registers.length).toBeLessThan(frame?.registers.length ?? 0);
    }
  });

  it('refuses a snapshot of a format version it does not know, saying so', async () => {
    const test = await readingBack((snapshot) =>
      written(snapshot).replace(versionAtEnd, '"version":99}'),
    );
    await expect(test.wake('p/1')).rejects.toThrow(FormatError);
    await expect(test.wake('p/1')).rejects.toThrow(version99Refused);
  });

  it('refuses a snapshot of a shape no snapshot has', async () => {
    const test = await readingBack((snapshot) =>
      written(snapshot).replace('"serial":', '"unknown":0,"serial":'),
    );
    await expect(test.wake('p/1')).rejects.toThrow(FormatError);
  });

  it.each([6, 7, 8, 9, 10])(
    'refuses a v%i Definition before running or changing a waiting instance',
    async (version) => {
      // The version check runs before the host interprets any instruction or admits the bytes.
      const previous = defineBinaryFormat('istalang-definition', version, tables).write(
        waitingProgram.definition,
      );
      const hash = contentHash(previous);
      const { store, clock } = await readingBack((snapshot) =>
        written({ ...snapshot, definition: hash }),
      );
      store.writeDefinition(hash, previous);
      const { runtime, wake } = testRuntime({ store, clock, natives: {} });
      const before = store.readSnapshot('p/1');
      const commits = store.commits.length;
      const definitions = store.definitions.length;
      const refused = `istalang-definition version ${version} is not supported`;
      expect(() =>
        runtime.deploy({ definition: waitingProgram.definition, hash, bytes: previous }),
      ).toThrow(refused);
      expect(store.definitions).toHaveLength(definitions);
      clock.set(10n);
      await expect(wake('p/1')).rejects.toThrow(refused);
      expect(store.readSnapshot('p/1')).toBe(before);
      expect(store.commits).toHaveLength(commits);
    },
  );

  it('refuses a snapshot whose Definition the store lacks', async () => {
    const test = await readingBack((snapshot) =>
      written({ ...snapshot, definition: '0'.repeat(snapshot.definition.length) }),
    );
    await expect(test.wake('p/1')).rejects.toThrow(
      expect.objectContaining({ reason: 'unknownDefinition' }),
    );
  });

  it('refuses a snapshot naming an object it does not hold', async () => {
    const test = await readingBack((snapshot) =>
      written({ ...snapshot, live: [...snapshot.live, snapshot.serial + 1] }),
    );
    await expect(test.wake('p/1')).rejects.toThrow(
      expect.objectContaining({ reason: 'snapshotMismatch' }),
    );
  });

  it.each<[string, (execution: PersistedExecution) => PersistedExecution]>([
    ['a frame standing where no call waits', (execution) => ({ ...execution, parkedAt: 0 })],
    ['a park label outside its function', (execution) => ({ ...execution, parkedAt: 10_000 })],
    [
      'a register outside its frame',
      (execution) => ({ ...execution, registers: [...execution.registers, null] }),
    ],
    ['a frame of a function that is not code', (execution) => ({ ...execution, function: 10_000 })],
  ])('refuses a snapshot with %s, before resuming', async (_case, change) => {
    const test = await readingBack((snapshot) =>
      written({
        ...snapshot,
        objects: snapshot.objects.map((object) =>
          object.kind === 'execution' ? change(object) : object,
        ),
      }),
    );
    test.clock.set(10n);
    const commits = test.store.commits.length;
    await expect(test.wake('p/1')).rejects.toThrow(
      expect.objectContaining({ reason: 'snapshotMismatch' }),
    );
    expect(test.store.commits).toHaveLength(commits);
  });

  it('refuses an instance the store lacks', async () => {
    const test = await readingBack(written);
    await expect(test.wake('nobody')).rejects.toThrow(Refusal);
  });
});
