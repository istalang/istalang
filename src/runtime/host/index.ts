/**
 * The runtime as a host uses it (§17.3): give it the host binding (binding.ts), deploy a
 * Definition, start what it may start, and wake, inspect, retry and terminate the instances its
 * code reaches.
 *
 * - A Definition arrives encoded with the bytes the store keeps (definition/definition.ts). Deploy
 *   checks the envelope and then the store's extern signatures (§17.2,
 *   host/boundary/extern-signatures.ts) before it stores the Definition, so a refused one is never
 *   stored. It checks them at every deploy, even of a hash already known, which a store may hold
 *   from before it checked; recording them again is idempotent. Each hash is compiled and stored
 *   once. Definitions loaded from the store are fully validated.
 * - Instances are the world's (durable-world.ts): each committed to the store at every segment's
 *   end, so a runtime opened over the same store goes on where an earlier one committed (§14). One
 *   the world doesn't hold is read from the store with the Definition its snapshot names.
 * - What a host asks of one instance is instance-calls.ts's.
 */

import {
  type EncodedDefinition,
  type KeyedDefinition,
  readDefinition,
  requireDefinitionEnvelope,
} from '../../definition/definition.ts';
import { runTablesOf } from '../../definition/tables/run-tables.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { Refusal } from '../refusal.ts';
import { compiledInProcess } from '../run/compiled/in-process.ts';
import type { HostBinding } from './binding.ts';
import { recordExternSignatures } from './boundary/extern-signatures.ts';
import { DurableWorld } from './durable-world.ts';
import { type InstanceCalls, instanceCalls } from './instance-calls.ts';
import type { WorldProgram } from './instances/resident.ts';
import { type DeployedProgram, deployed } from './programs.ts';

export interface Runtime extends InstanceCalls {
  readonly deploy: (encoded: EncodedDefinition) => DeployedProgram;
}

export function createRuntime(binding: HostBinding): Runtime {
  const byHash = new Map<string, WorldProgram>();
  const bind = (hash: string): WorldProgram =>
    memo(byHash, hash, () => {
      const bytes = binding.store.readDefinition(hash);
      if (bytes === undefined) {
        throw new Refusal('unknownDefinition', `The store holds no Definition ${hash}.`);
      }
      return worldProgram(readDefinition(bytes));
    });
  const world = new DurableWorld(binding, bind);
  const deploy = (encoded: EncodedDefinition): DeployedProgram => {
    requireDefinitionEnvelope(encoded.bytes);
    const program = byHash.get(encoded.hash) ?? worldProgram(encoded);
    recordExternSignatures(binding.store, encoded.definition);
    memo(byHash, encoded.hash, () => {
      binding.store.writeDefinition(encoded.hash, encoded.bytes);
      return program;
    });
    return deployed(world, program);
  };
  return { deploy, ...instanceCalls(world) };
}

/** The program a world runs of `keyed`, compiled in process. */
function worldProgram({ definition, hash }: KeyedDefinition): WorldProgram {
  return { tables: runTablesOf(definition), hash, code: compiledInProcess(definition) };
}
