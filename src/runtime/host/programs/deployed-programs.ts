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
 * - **A legend is written and read once per process,** however many runtimes deploy its program, as a
 *   host making a runtime an activation does: its text is kept by the program's legend, and an older
 *   one's reading by that text and the legend it translates to, so instances share its plan too and
 *   a store holding another text is read afresh.
 * - Which program an instance should run while its own still can is the host's to say, not this
 *   module's.
 */

import {
  type EncodedDefinition,
  readDefinition,
  requireDefinitionEnvelope,
} from '../../../definition/definition.ts';
import { FormatError } from '../../../definition/formats/format.ts';
import {
  type Legend,
  legendFormat,
  legendOf,
  legendTextOf,
} from '../../../definition/run/legend.ts';
import { keyedTablesOf } from '../../../definition/run/program-identity.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { Refusal } from '../../refusal.ts';
import { compiledInProcess } from '../../run/compiled/in-process.ts';
import type { InstanceStore } from '../../store.ts';
import { endAlone, type Snapshot } from '../instances/snapshot/format.ts';
import type { KnownPrograms, ReadSnapshot } from './known-programs.ts';
import type { WorldProgram } from './program.ts';
import { translated } from './translation/index.ts';
import { asItIs } from './translation/translated.ts';

/** Each legend's older ones, by the text a store keeps of each (the banner). */
const olderLegends = new WeakMap<Legend, Map<string, Legend>>();

/** The legend `text` writes, an older program's than the one of legend `running`. */
function olderLegendOf(running: Legend, text: string): Legend {
  return memo(
    memo(olderLegends, running, () => new Map<string, Legend>()),
    text,
    () => legendFormat.read(text),
  );
}

/** The programs deployed to a runtime over `store`, and those the store keeps. */
export class DeployedPrograms implements KnownPrograms {
  readonly #store: InstanceStore;
  readonly #byHash = new Map<string, WorldProgram>();
  /** The Definitions and the legends this runtime wrote to the store, by hash. */
  readonly #definitions = new Set<string>();
  readonly #legends = new Set<string>();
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
      this.#store.writeLegend(program.hash, legendTextOf(program.tables, program.keys));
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

  readonly runs = (hash: string, running?: WorldProgram): WorldProgram =>
    this.#runner(hash, running).program;

  readonly read = (snapshot: Snapshot, running?: WorldProgram): ReadSnapshot => {
    const { definition: hash } = snapshot;
    const { program, legend } = this.#runner(hash, running);
    if (legend === undefined) {
      return { program, ...asItIs(snapshot) };
    }
    const to = { hash: program.hash, legend: legendOfRunning(program) };
    return { program, ...translated(snapshot, olderLegendOf(to.legend, legend), to) };
  };

  readonly readEnd = (snapshot: Snapshot, running?: WorldProgram): ReadSnapshot => {
    const { program, legend } = this.#runner(snapshot.definition, running);
    if (legend === undefined) {
      return this.read(snapshot, running);
    }
    const end = endAlone(snapshot);
    // Only an outcome holds what the older program numbered.
    return end.status.kind === 'finished'
      ? { ...this.read(end, running), released: [] }
      : { program, ...asItIs({ ...end, definition: program.hash }) };
  };

  /**
   * The program running an instance the one of identity `hash` committed, and, where that is
   * another, the older one's legend as the store keeps it; refused where there is no such program
   * or legend.
   */
  #runner(
    hash: string,
    running: WorldProgram | undefined = this.#last,
  ): { readonly program: WorldProgram; readonly legend?: string } {
    const own = this.#ownIfRunnable(hash);
    if ('program' in own) {
      return own;
    }
    const legend = this.#store.readLegend(hash);
    if (running === undefined || legend === undefined) {
      throw own.refused;
    }
    return { program: running, legend };
  }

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

/** The legend of `program`, another's snapshot is read by; one making no instances stands for none. */
function legendOfRunning({ tables, keys }: WorldProgram): Legend {
  if (keys === undefined) {
    throw new Refusal('untranslatable', 'The program running makes no instances.');
  }
  return legendOf(tables, keys);
}
