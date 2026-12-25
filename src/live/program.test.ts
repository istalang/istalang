/**
 * Which function a start names (program.ts): `main` only where the start names none. A host
 * handing the key of a function its build lacks hands `undefined`, which names no function, so it
 * is refused as an unknown key, never taken for `main`.
 */

import { describe, expect, it } from 'vitest';
import { embeddedOf } from '../codegen/build/built-module.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { lines } from '../compiler/parser/parse.test-kit.ts';
import { compiledInProcess } from '../runtime/run/compiled/in-process.ts';
import { testRuntime } from '../runtime/runtime.test-kit.ts';
import { type LiveStart, program } from './program.ts';

const { definition } = compiledEncoded(
  lines('live async fn main() -> Int: 1', 'live async fn other(n: Int) -> Int: n'),
);
const built = program(embeddedOf(definition), compiledInProcess(definition));

/** How a start of `built` ends: its outcome's text, or the refusal's message. */
async function ended(start?: LiveStart): Promise<string> {
  try {
    const end = await built.start(start);
    return end.kind === 'finished' ? (end.encoded?.text ?? 'unencoded') : end.kind;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const refusal =
  "A start's 'function' is undefined, which names no function of the program. Leave it out to start 'main'.";

describe('the function a start names', () => {
  it('is main where the start names none', async () => {
    expect(await ended()).toBe('1');
    expect(await ended({})).toBe('1');
  });

  it('is the one its key names', async () => {
    expect(await ended({ function: '/pkg/main.other(Int)', arguments: [7] })).toBe('7');
  });

  it.each([[[]], [[7]]])(
    'is none for a key that is undefined, with arguments %j',
    async (given) => {
      // What a host's own `slots.newer` gives when its build lacks that slot.
      const start = { function: undefined, arguments: given } as unknown as LiveStart;
      expect(await ended(start)).toBe(refusal);
    },
  );

  it("is none for a key that is undefined in a start of a host's runtime either", async () => {
    const deployed = testRuntime().runtime.deploy(built.compiled);
    const request = { function: undefined } as unknown as { function: string };
    await expect(deployed.start('run', request)).rejects.toThrow(refusal);
    await expect(deployed.start('run')).resolves.toMatchObject({ state: { kind: 'finished' } });
  });
});
