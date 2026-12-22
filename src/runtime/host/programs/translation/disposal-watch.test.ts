/**
 * A wait on a disposable's `disposed()` whose weak reference nothing names any more (§16): the
 * disposal still ends it once the instance is read back, in its own program or another.
 */

import { expect, it } from 'vitest';
import { built, call, upgraded } from './translation.test-kit.ts';

const watching = (...extra: readonly string[]) =>
  built(
    "from '/std/inbox' import Inbox as Box",
    'shared struct Held { boxes: Array<Box<Int>> }',
    'ista const held = new Held{boxes: [Box.create<Int>()]}',
    'ista fn watch() -> Future<Unit, Ista>: WeakRef(held->boxes[0]).disposed()',
    'ista async fn ask() -> Int:',
    '  await watch()',
    '  7',
    'ista fn release(): held->boxes = []',
    ...extra,
  );

it.each([
  ['its own program', watching()],
  ['another', watching('ista fn added() -> Int: 1')],
])('ends a wait on a disposal, read back in %s', async (_, newer) => {
  const { program } = await upgraded(watching(), newer, (older) =>
    older.activate('case', { call: call('ask', 'ask()') }),
  );
  const { answers } = await program.activate('case', { call: call('release', 'release()') });
  const later = await program.activate('case');
  expect([...answers, ...later.answers]).toContainEqual({
    call: 'ask',
    kind: 'returned',
    value: 7n,
  });
});
