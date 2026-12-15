/**
 * The runtime as a host uses it (§17.3): deploy a program, start what it may start, activate its
 * contexts, and retry, terminate and inspect the instances its code reaches. Each call that runs
 * code runs in a world of its own over the shared store, bound to the externs it gives
 * (entries/hosting.ts).
 *
 * - **One identity per program**: the hash of its run tables (definition/tables/run-tables.ts
 *   `keyedTablesOf`), whether deployed from a Definition or as a built module, which every snapshot
 *   names and `runtime.version()` reads. Each is compiled or taken once.
 * - A Definition arrives encoded with the bytes the store keeps (definition/definition.ts). Deploy
 *   checks the envelope before it stores the Definition, under the program's identity, so a refused
 *   one is never stored. Definitions loaded from the store are fully validated, and one whose
 *   identity isn't the one it was stored under is refused.
 * - A built module brings its code, so the store keeps nothing of it: a runtime runs its instances
 *   once the host deploys it again.
 * - Externs are the host's to bind per program (§17.2): a key means one declaration within a
 *   program by construction, so nothing is checked across the programs of a store.
 * - Instances are committed to the store at every segment's end, so any world over the same store
 *   goes on where an earlier one committed (§14).
 */

import {
  type EncodedDefinition,
  readDefinition,
  requireDefinitionEnvelope,
} from '../../definition/definition.ts';
import { keyedTablesOf } from '../../definition/tables/run-tables.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { Refusal } from '../refusal.ts';
import { compiledInProcess } from '../run/compiled/in-process.ts';
import type { HostBinding } from './binding.ts';
import { Hosting } from './entries/hosting.ts';
import { type InstanceCalls, instanceCalls } from './entries/instance-calls.ts';
import { type DeployedProgram, deployed } from './entries/programs.ts';
import type { WorldProgram } from './program.ts';

export interface Runtime extends InstanceCalls {
  /** Deploys a program: a Definition, or a built module's tables and code (`istalang/live`). */
  readonly deploy: (program: EncodedDefinition | WorldProgram) => DeployedProgram;
}

export function createRuntime(binding: HostBinding): Runtime {
  const byHash = new Map<string, WorldProgram>();
  /** The Definitions this runtime wrote to the store, by hash. */
  const stored = new Set<string>();
  const bind = (hash: string): WorldProgram =>
    memo(byHash, hash, () => {
      const bytes = binding.store.readDefinition(hash);
      if (bytes === undefined) {
        throw new Refusal('unknownDefinition', `The store holds no Definition ${hash}.`);
      }
      const program = worldProgram(readDefinition(bytes));
      if (program.hash !== hash) {
        throw new Refusal(
          'unknownDefinition',
          `The store's Definition ${hash} is another program.`,
        );
      }
      return program;
    });
  const hosting = new Hosting(binding, bind);
  const deploy = (given: EncodedDefinition | WorldProgram): DeployedProgram => {
    if (!('bytes' in given)) {
      return deployed(
        hosting,
        memo(byHash, given.hash, () => given),
      );
    }
    requireDefinitionEnvelope(given.bytes);
    // Written at its first deploy as a Definition, even after its built module, which writes
    // nothing, took the identity: a runtime over the same store without the module reads it there.
    // Once per runtime, as deploying it again changes nothing (deploy.test.ts).
    if (!stored.has(given.hash)) {
      binding.store.writeDefinition(given.hash, given.bytes);
      stored.add(given.hash);
    }
    return deployed(
      hosting,
      memo(byHash, given.hash, () => worldProgram(given)),
    );
  };
  return { deploy, ...instanceCalls(hosting) };
}

/** The program a world runs of `definition`, compiled in process. */
function worldProgram(encoded: Pick<EncodedDefinition, 'definition'>): WorldProgram {
  return { ...keyedTablesOf(encoded), code: compiledInProcess(encoded.definition) };
}
