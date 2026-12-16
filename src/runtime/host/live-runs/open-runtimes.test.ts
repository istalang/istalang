/**
 * The runtimes live code opens over the host's store (§17.1, open-runtimes.ts): opening one resumes
 * the instances stored there that haven't ended, which run on while the live code runs.
 */

import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { recordingStore, startToEnd, testRuntime } from '../../runtime.test-kit.ts';
import { memoryStore } from '../../store.ts';
import type { HostExterns } from '../boundary/host-natives.ts';

/**
 * A program whose first run leaves `o1/1` waiting on a timer as it ends, and whose second opens a
 * runtime and waits past that timer.
 */
const resuming = compiledEncoded(
  lines(
    "import * as time from '/std/time'",
    runtimeImport,
    'extern fn phase() -> Int',
    'extern fn note(text: String)',
    'ista async fn later():',
    '  await time.delay(1s)',
    '  note("resumed")',
    'ista async fn begin() -> Int:',
    '  spawn later()',
    '  0',
    'ista async fn idle() -> Int:',
    '  await time.delay(2s)',
    '  1',
    'live async fn main() -> Int:',
    '  if phase() == 1:',
    '    return await runtime.run("o1") begin()',
    '  await runtime.run("o2") idle()',
  ),
);

describe('a runtime opened over a store', () => {
  it("resumes the instances stored there that haven't ended", async () => {
    const store = memoryStore();
    const notes: string[] = [];
    let phase = 1n;
    const host: HostExterns = {
      '/pkg/main.phase()': () => phase,
      '/pkg/main.note(String)': (text: unknown) => {
        notes.push(String(text));
        return null;
      },
    };
    const first = testRuntime({ externs: host, store: recordingStore(store) });
    expect(await startToEnd(first, resuming)).toEqual({ kind: 'finished', outcome: '0' });
    expect(notes).toEqual([]);

    phase = 2n;
    const second = testRuntime({ externs: host, store: recordingStore(store) });
    expect(await startToEnd(second, resuming)).toEqual({ kind: 'finished', outcome: '1' });
    expect(notes).toEqual(['resumed']);
    expect(second.runtime.inspect('o1/1').state).toMatchObject({ kind: 'finished' });
  });
});
