/**
 * An instance committed in one program and going on in another (translation.test.ts,
 * watched.test.ts): the older is deployed as a built module, whose store so keeps no code of it,
 * then the newer in a fresh runtime over that store.
 */

import { runtimeImport } from '../../../../../test/main-runs.test-kit.ts';
import { embeddedOf } from '../../../../codegen/build/built-module.ts';
import { compiledEncoded } from '../../../../compiler/compile.test-kit.ts';
import { lines } from '../../../../compiler/parser/parse.test-kit.ts';
import { program as builtProgram } from '../../../../live/program.ts';
import { compiledInProcess } from '../../../run/compiled/in-process.ts';
import { type RecordingStore, recordingStore, testRuntime } from '../../../runtime.test-kit.ts';
import type { HostExterns } from '../../boundary/host-natives.ts';
import type { DeployedProgram } from '../../entries/programs.ts';

/** `source`'s program as a host deploys its Definition. */
export function encoded(...source: readonly string[]) {
  return compiledEncoded(
    lines(
      runtimeImport,
      "from '/std/inbox' import Inbox",
      ...source,
      'live async fn main(): return',
    ),
  );
}

/** `source`'s program as a host deploys its built module. */
export function built(...source: readonly string[]) {
  const { definition } = encoded(...source);
  return builtProgram(embeddedOf(definition), compiledInProcess(definition)).compiled;
}

export const call = (id: string, start: string, given: readonly unknown[] = []) => ({
  id,
  start: `/pkg/main.${start}`,
  arguments: given,
  create: true,
});

export type Built = ReturnType<typeof built>;

/** What `program` answers the call `start` of the context `case` with. */
export async function answered(
  program: DeployedProgram,
  start: string,
  given: readonly unknown[] = [],
): Promise<unknown> {
  const { answers } = await program.activate('case', { call: call(start, start, given) });
  const answer = answers.find((each) => each.call === start);
  return answer?.kind === 'returned' ? answer.value : answer;
}

/** `older`, run by `before`, then `newer`, over the store it left. */
export async function upgraded(
  older: Built,
  newer: Built,
  before: (program: DeployedProgram) => Promise<unknown>,
  externs: HostExterns = {},
): Promise<{ readonly program: DeployedProgram; readonly store: RecordingStore }> {
  const store = recordingStore();
  // Every commit counts its holders again, so what completing a value miscounted fails here.
  const options = { store, externs, holderTestMode: { audits: true } };
  await before(testRuntime(options).runtime.deploy(older));
  return { store, program: testRuntime(options).runtime.deploy(newer) };
}

/** An inbox of a context's, and the call giving it an answer. */
export const waiting = [
  'ista const answers = Inbox.create<String>()',
  'ista fn deliver(answer: String): answers.send(answer)',
];
