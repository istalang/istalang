/**
 * The runtime as a host uses it (§17.3): deploy a program, start what it may start, activate its
 * contexts, and retry, terminate and inspect the instances its code reaches. Each call that runs
 * code runs in a world of its own over the shared store, bound to the externs it gives
 * (entries/entry-worlds.ts).
 *
 * - **One identity per program** (definition/run/program-identity.ts `keyedTablesOf`),
 *   whether deployed from a Definition or as a built module, which every snapshot names and
 *   `runtime.version()` reads. Each is compiled or taken once.
 * - A Definition arrives encoded with the bytes the store keeps (definition/definition.ts), a built
 *   module with its code, of which the store keeps nothing but what its snapshots mean. Which
 *   program runs an instance read back is programs/deployed-programs.ts's to say.
 * - Externs are the host's to bind per program (§17.2): a key means one declaration within a
 *   program by construction, so nothing is checked across the programs of a store.
 * - Instances are committed to the store at every segment's end, so any world over the same store
 *   goes on where an earlier one committed (§14).
 */

import type { EncodedDefinition } from '../../definition/definition.ts';
import type { HostBinding } from './binding.ts';
import { EntryWorlds } from './entries/entry-worlds.ts';
import { type InstanceCalls, instanceCalls } from './entries/instance-calls.ts';
import { type DeployedProgram, deployed } from './entries/programs.ts';
import { DeployedPrograms } from './programs/deployed-programs.ts';
import type { WorldProgram } from './programs/program.ts';

export interface Runtime extends InstanceCalls {
  /** Deploys a program: a Definition, or a built module's tables and code (`ista/live`). */
  readonly deploy: (program: EncodedDefinition | WorldProgram) => DeployedProgram;
}

export function createRuntime(binding: HostBinding): Runtime {
  const programs = new DeployedPrograms(binding.store);
  const entryWorlds = new EntryWorlds(binding, programs);
  return {
    deploy: (given) => deployed(entryWorlds, programs.deploy(given)),
    ...instanceCalls(entryWorlds),
  };
}
