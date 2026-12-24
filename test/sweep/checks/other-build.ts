/**
 * An instance going on in another build of its program than it last committed in ends as one staying
 * in its own does (docs/arch/runtime.md, "Snapshots"): each context start of a program a host can
 * call with nothing is driven to its end, or to where no time wakes it, every instance it reaches
 * woken as its timer comes due, then read back as it was left, each activation in a fresh runtime
 * over one store. In one run every
 * activation is of the optimized program; in the other they take turns with its twin left
 * unoptimized (compile-order.ts), whose registers, labels and tables are its own, so every snapshot is translated
 * (runtime/host/programs/translation/). Folded alike in both: a closure of an entry several
 * instances share with no dictionary doesn't say which it is, so a build running them apart
 * refuses it (translation/plan.ts). Both are deployed as built modules, which leave the store
 * their legends and no code to run an older snapshot with.
 *
 * - A program of a batch is driven on its own starts' share of both of the batch's builds
 *   (definition/analysis/narrowed.test-kit.ts): each activation's runtime writes and reads the
 *   legend of all it deploys, so the batch whole would cost each case every other's.
 * - What each activation shows is compared: how the instance stands, what it logged and answered,
 *   but for traces, which name an unoptimized frame's place another way.
 * - An activation refused or failed (an extern no host here gives) shows its message, alike too.
 * - What it holds of a program is each activation made of an instance the other build committed.
 */

import { expect } from 'vitest';
import { narrowedTo } from '../../../src/definition/analysis/narrowed.test-kit.ts';
import type { Definition } from '../../../src/definition/tables/index.ts';
import { compareOrdered } from '../../../src/foundation/language/values/order.ts';
import { unreachable } from '../../../src/foundation/structures/unreachable.ts';
import { ManualClock } from '../../../src/runtime/clock.ts';
import { createRuntime } from '../../../src/runtime/host/index.ts';
import { snapshotFormat } from '../../../src/runtime/host/instances/snapshot/format.ts';
import type { WorldProgram } from '../../../src/runtime/host/programs/program.ts';
import type { InstanceState } from '../../../src/runtime/instance-state.ts';
import { seedBytes } from '../../../src/runtime/random-draws.ts';
import { type InstanceStore, memoryStore } from '../../../src/runtime/store.ts';
import { stdNatives } from '../../../src/stdlib/natives.ts';
import { worldProgramOf } from '../../golden/pipeline/index.ts';
import type { ProgramSubject } from '../../golden/subjects.ts';
import { type Check, compiledOf } from '../swept.ts';
import { unoptimizedTwinOf } from './compile-order.ts';

/** How many activations a start is driven for: a program waking itself for good ends nowhere. */
const activations = 24;

/** The context each start is called into. */
const context = 'case';

/** What driving `start` shows, activation by activation, each of the next of `programs` in turn. */
async function driven(
  programs: readonly WorldProgram[],
  start: string,
): Promise<readonly unknown[]> {
  const store = memoryStore();
  const clock = new ManualClock();
  const shown: unknown[] = [];
  const activated = async (instance: string, call: { readonly start?: string } = {}) => {
    const program = programs[shown.length % programs.length];
    const runtime = createRuntime({
      natives: stdNatives,
      store,
      clock,
      seed: new Uint8Array(seedBytes),
      holderTestMode: { audits: true },
    });
    const { start: called } = call;
    try {
      const { state, logs, answers } = await runtime
        .deploy(program ?? unreachable('A build runs each activation.'))
        .activate(instance, {
          ...(called === undefined ? {} : { call: { id: 'c', create: true, start: called } }),
        });
      shown.push([instance, standing(state), logs, answers.map(untraced)]);
    } catch (error) {
      shown.push([instance, error instanceof Error ? error.message : String(error)]);
    }
  };
  await activated(context, { start });
  const waking = new Waking(store, clock);
  for (let next = waking.next(); next && shown.length < activations; next = waking.next()) {
    // biome-ignore lint/performance/noAwaitInLoops: each activation goes on from the one before.
    await activated(next);
  }
  // Each instance left, ended or waiting for good, is read back by the other build too.
  for (const instance of [...store.instances(), ...store.instances()]) {
    // biome-ignore lint/performance/noAwaitInLoops: each activation goes on from the one before.
    await activated(instance);
  }
  return shown;
}

/** Which instance of `store` a host wakes next: as its timer comes due, or what it watches ends. */
class Waking {
  readonly #store: InstanceStore;
  readonly #clock: ManualClock;
  /** The ends already told, by who watched them. */
  readonly #told = new Set<string>();

  constructor(store: InstanceStore, clock: ManualClock) {
    this.#store = store;
    this.#clock = clock;
  }

  /** The next to wake, the clock moved to when; none when nothing can wake any. */
  next(): string | undefined {
    const snapshots = this.#store
      .instances()
      .toSorted(compareOrdered)
      .map((name) => snapshotFormat.read(this.#store.readSnapshot(name) ?? ''));
    const active = snapshots.filter(({ status }) => status.kind === 'active');
    const ended = new Set(
      snapshots.flatMap(({ instance, status }) => (status.kind === 'active' ? [] : [instance])),
    );
    for (const { instance, watches } of active) {
      const told = watches.find(
        (watch) => ended.has(watch.instance) && !this.#told.has(`${instance} ${watch.instance}`),
      );
      if (told !== undefined) {
        this.#told.add(`${instance} ${told.instance}`);
        return instance;
      }
    }
    const [first] = active
      .flatMap(({ instance, timers }) => timers.map(({ at }) => ({ instance, at })))
      .toSorted((one, other) => Number(one.at - other.at));
    if (first !== undefined && first.at > this.#clock.now()) {
      this.#clock.set(first.at);
    }
    return first?.instance;
  }
}

/** `state` without what names a build's own: its outcome as JSON, its trace left out. */
function standing(state: InstanceState): unknown {
  return state.kind === 'finished' ? { kind: state.kind, encoded: state.encoded } : untraced(state);
}

function untraced(shown: object): unknown {
  return { ...shown, trace: undefined };
}

async function endsAlike(_: undefined, { subject }: { readonly subject: ProgramSubject }) {
  const { definition, start } = compiledOf(subject);
  const module = start.key?.slice(0, -'main()'.length);
  const isOwn = ({ key }: { readonly key: string }) =>
    module === undefined || key.startsWith(module);
  const own = definition.starts.filter(isOwn);
  const starts = own.filter(({ runs, function: entry }) => {
    const code = definition.functions[entry];
    return runs === 'context' && code?.kind === 'code' && code.parameters.length === 0;
  });
  if (starts.length === 0) {
    return { skipped: 'has no context start a host can call with nothing' };
  }
  const programOf = (build: Definition) =>
    worldProgramOf(
      module === undefined
        ? build
        : narrowedTo(
            build,
            own.map(({ key }) => key),
          ),
    );
  const committing = programOf(definition);
  const other = programOf(unoptimizedTwinOf(subject));
  let crossed = 0;
  for (const { key } of starts) {
    // biome-ignore lint/performance/noAwaitInLoops: a start is driven to its end before the next.
    const turns = await driven([committing, other], key);
    expect(turns, key).toEqual(await driven([committing], key));
    crossed += turns.length - 1;
  }
  return crossed;
}

export const otherBuild: Check = { holds: { stating: endsAlike, example: endsAlike } };
