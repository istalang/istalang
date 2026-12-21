/**
 * The programs a runtime runs instances with (§17.1), by their identities, and which of them reads
 * each snapshot back.
 *
 * - **Its own, while the store can run it:** the one deployed here, else the Definition the store
 *   keeps, read, validated and compiled once. A built module brings its code, so the store keeps
 *   none of it.
 * - **Else the running one,** its snapshot translated (programs/translation/): the program the
 *   host activates or starts, or, for a host call naming none, the one deployed last. The store
 *   keeps the legend of every program deployed that makes instances, a Definition's and a built
 *   module's alike, so what its snapshots mean outlives the program.
 * - Which program an instance should run while its own still can is the host's to say, not this
 *   module's.
 */

import {
  type EncodedDefinition,
  readDefinition,
  requireDefinitionEnvelope,
} from '../../../definition/definition.ts';
import { FormatError } from '../../../definition/formats/format.ts';
import { type Legend, legendFormat, legendOf } from '../../../definition/run/legend.ts';
import { keyedTablesOf } from '../../../definition/run/program-identity.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { Refusal } from '../../refusal.ts';
import { compiledInProcess } from '../../run/compiled/in-process.ts';
import type { InstanceStore } from '../../store.ts';
import { endAlone, type Snapshot } from '../instances/snapshot/format.ts';
import type { KnownPrograms, ReadSnapshot } from './known-programs.ts';
import type { WorldProgram } from './program.ts';
import { type ProgramMeaning, translated } from './translation/index.ts';
import { asItIs } from './translation/translated.ts';

/** The programs deployed to a runtime over `store`, and those the store keeps. */
export class DeployedPrograms implements KnownPrograms {
  readonly #store: InstanceStore;
  readonly #byHash = new Map<string, WorldProgram>();
  /** The Definitions and the legends this runtime wrote to the store, by hash. */
  readonly #definitions = new Set<string>();
  readonly #legends = new Set<string>();
  /** The legends read from the store, by hash: kept, so instances of one program share a plan. */
  readonly #olderLegends = new Map<string, Legend>();
  #last: WorldProgram | undefined;

  constructor(store: InstanceStore) {
    this.#store = store;
  }

  /**
   * The program `given` is, run from now on. A Definition is checked for its envelope before the
   * store keeps it, so a refused one is never stored; and is written at its first deploy as one,
   * even after its built module took the identity: a runtime over the same store without the module
   * reads it there. Each is written once per runtime, as deploying it again changes nothing.
   */
  deploy(given: EncodedDefinition | WorldProgram): WorldProgram {
    if ('bytes' in given) {
      requireDefinitionEnvelope(given.bytes);
      if (!this.#definitions.has(given.hash)) {
        this.#store.writeDefinition(given.hash, given.bytes);
        this.#definitions.add(given.hash);
      }
    }
    const program = memo(this.#byHash, given.hash, () =>
      'bytes' in given ? worldProgram(given) : given,
    );
    if (program.keys !== undefined && !this.#legends.has(program.hash)) {
      const legend = legendOf(program.tables, program.keys);
      this.#store.writeLegend(program.hash, legendFormat.write(legend));
      this.#legends.add(program.hash);
    }
    this.#last = program;
    return program;
  }

  readonly own = (hash: string): WorldProgram =>
    memo(this.#byHash, hash, () => {
      const bytes = this.#store.readDefinition(hash);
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

  readonly read = (
    snapshot: Snapshot,
    running: WorldProgram | undefined = this.#last,
  ): ReadSnapshot => {
    const { definition: hash } = snapshot;
    const own = this.#ownIfRunnable(hash);
    if ('program' in own) {
      const { program } = own;
      return { program, ...translated(snapshot, meaningOf(program), meaningOf(program)) };
    }
    const kept = this.#store.readLegend(hash);
    if (running === undefined || kept === undefined) {
      throw own.refused;
    }
    const legend = memo(this.#olderLegends, hash, () => legendFormat.read(kept));
    const from = { hash, legend: () => legend };
    return { program: running, ...translated(snapshot, from, meaningOf(running)) };
  };

  readonly readEnd = (
    snapshot: Snapshot,
    running: WorldProgram | undefined = this.#last,
  ): ReadSnapshot => {
    if (running === undefined || 'program' in this.#ownIfRunnable(snapshot.definition)) {
      return this.read(snapshot, running);
    }
    const end = endAlone(snapshot);
    // Only an outcome holds what the older program numbered.
    return end.status.kind === 'finished'
      ? { ...this.read(end, running), released: [] }
      : { program: running, ...asItIs({ ...end, definition: running.hash }) };
  };

  /** The program of identity `hash`, or why nothing here runs it: none kept, or none readable. */
  #ownIfRunnable(
    hash: string,
  ): { readonly program: WorldProgram } | { readonly refused: Refusal | FormatError } {
    try {
      return { program: this.own(hash) };
    } catch (error) {
      if (error instanceof Refusal || error instanceof FormatError) {
        return { refused: error };
      }
      throw error;
    }
  }
}

/** The program a world runs of `encoded`'s Definition, compiled in process. */
function worldProgram(encoded: EncodedDefinition): WorldProgram {
  return { ...keyedTablesOf(encoded), code: compiledInProcess(encoded.definition) };
}

/** `program` as a snapshot is read in it; one making no instances can stand for none. */
function meaningOf({ hash, tables, keys }: WorldProgram): ProgramMeaning {
  return {
    hash,
    legend: () => {
      if (keys === undefined) {
        throw new Refusal('untranslatable', 'The program running makes no instances.');
      }
      return legendOf(tables, keys);
    },
  };
}
