/**
 * What a run gives every native besides its own call (runtime/natives/index.ts
 * `NativeCapabilities`), built once per run: futures, the weak side, resources, random draws, logs,
 * instances, contexts (§17.1), the program's starts (§19.2) and the run's own primitives
 * (run-primitives.ts).
 *
 * - Random draws are the instance's, numbered from its seed, so a segment run again draws the same
 *   (§19.2); a log record is stamped with the instance and the time its segment started.
 * - A spawn carries the entry encoding the instance's outcome, where its type's codec has one.
 * - A call into a context settles a live future with how it ended (`instanceEnding`), which the
 *   std's Istalang makes the `Result` code reads. A runtime opened is a resource holding its number,
 *   a bigint as every payload's integers are (definition/values/on-disk.ts `externPayload`),
 *   whose disposal closes it (host/live-runs/open-runtimes.ts).
 * - The test world (inspection, watches) is the world's, in a test only; function slots are the
 *   run's own.
 * - What `json.encode` wrote values as is the run's (holders/lifetimes/index.ts `written`), but a
 *   test world's, which keeps none (§18).
 */

import { frameOf, type RunTables } from '../../definition/tables/run-tables.ts';
import { outcomeEncoderOf } from '../../definition/tables/type-facts.ts';
import { closureValue, externValue } from '../../definition/values/builders.ts';
import { instanceHandle } from '../../definition/values/instance-handles.ts';
import type { Value } from '../../definition/values/values.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Clock } from '../clock.ts';
import type { LogRecord } from '../instance-state.ts';
import type { NativeCapabilities } from '../natives/index.ts';
import type { NativeContexts, WithTesting } from '../natives/instance-capabilities.ts';
import type { NativeEncodings, WithFutures, WithWeakSide } from '../natives/run-capabilities.ts';
import { type Refusing, requireAllowed } from './executions/refused-capabilities.ts';
import { referentOf } from './holders/weak-references.ts';
import type { TestingWorld } from './instances/world.ts';
import { Future } from './objects/future.ts';
import { Resource } from './objects/resource.ts';
import type { RunObject } from './objects/run-object.ts';
import type { WeakReference } from './objects/weak-reference.ts';
import type { Run } from './run.ts';
import { runPrimitivesOf } from './run-primitives.ts';
import { startKeyOf } from './start-keys.ts';

/** What the run's capabilities read of the host: its clock, where logs go, and what it refuses. */
interface CapabilitySeams {
  readonly clock: Clock;
  readonly log: (record: LogRecord) => void;
  readonly refusing?: Refusing | undefined;
}

/** The capabilities of `run`. */
export function capabilitiesOf(run: Run, seams: CapabilitySeams): NativeCapabilities {
  return {
    futures: futuresOf(run),
    weak: weakSideOf(run),
    resources: {
      create: (type, payload) => new Resource(run.newId(), type, payload) as unknown as Value,
      payloadOf: (handle) => (handle as unknown as Resource).payload,
    },
    random: {
      draw: () => {
        requireAllowed(seams.refusing, 'random');
        return run.draw();
      },
    },
    effects: { key: () => effectKeyOf(run) },
    logs: {
      write: (record) => {
        requireAllowed(seams.refusing, 'log');
        seams.log({ instance: run.instance.name, time: seams.clock.now(), ...record });
      },
    },
    instances: {
      spawn: (closure, type, options) => {
        const encoder = outcomeEncoderOf(run.tables.types, type);
        return instanceHandle(type, run.world.spawn(run, closure, { options, encoder }));
      },
      ended: (name) => run.endWatches.ended(name) as unknown as Value,
    },
    testing: testingOf(run),
    contexts: contextsOf(run),
    encodings: run.world.testing === undefined ? run.lifetimes.written : keepingNone,
    starts: {
      keyOf: (value) => startKeyOf(run.tables, value),
    },
    run: runPrimitivesOf(run),
  };
}

/** The key of the next effect `run`'s code has the host make (`NativeEffects`). */
function effectKeyOf({ instance }: Run): string | undefined {
  return instance.durable ? `${instance.name}#${instance.nextInSequence()}` : undefined;
}

/** The encodings of a run in a test world, which keeps none, so a mock sees every codec call. */
const keepingNone: NativeEncodings = { of: () => undefined, remember: () => undefined };

/** What a test's code asks of its world (§18); a native asking outside a test is a bug. */
function testingOf(run: Run): WithTesting['testing'] {
  const testWorld = (): TestingWorld =>
    run.world.testing ?? unreachable('A native asked for the test world, which only a test has.');
  return {
    bind: (target, bound) => run.slots.bind(target, bound),
    unbind: (binding) => run.slots.unbind(binding),
    inspect: (instance) => run.world.testing?.inspect(instance),
    watch: (instance, until) => testWorld().watch(run, instance, until),
    // Named by the instance and its next draw (§19.2), so a segment run again makes the same one.
    handle: (type) =>
      externValue(type, `testing.handle/${run.instance.name}#${run.instance.nextInSequence()}`),
  };
}

function futuresOf(run: Run): WithFutures['futures'] {
  return {
    timer: (at) => run.timer(at) as unknown as Value,
    filling: (future) => run.filling(future as unknown as Future),
  };
}

function weakSideOf(run: Run): WithWeakSide['weak'] {
  return {
    reference: (referent) =>
      run.weakReferences.of(referent as unknown as RunObject, () =>
        run.newId(),
      ) as unknown as Value,
    target: (weak) => referentOf(weak as unknown as WeakReference) as unknown as Value | undefined,
    watch: (weak) => run.disposedOf(weak as unknown as WeakReference) as unknown as Value,
  };
}

function contextsOf(run: Run): NativeContexts {
  return {
    hostStore: (type) => externValue(type, 'host'),
    open: (_store, type) => {
      const future = new Future(run.newId());
      run.world.open(run, future, (opener, runtime) => runtimeHandle(opener, type, runtime));
      return future as unknown as Value;
    },
    call: (_runtime, call) => {
      const future = new Future(run.newId());
      run.world.call(run, call, future);
      return future as unknown as Value;
    },
    served: (runtime, known) => {
      const future = new Future(run.newId());
      run.world.served(run, numberOf(runtime), known, future);
      return future as unknown as Value;
    },
    jobServer: () => {
      const server = jobServerOf(run.tables);
      return server === undefined ? undefined : closureValue(server.serve, []);
    },
  };
}

/**
 * The handle of the open runtime numbered `runtime`, a `_Runtime` of type `type`, made in `run`: a
 * resource whose disposal, the runtime's own, closes it (runtime.ista).
 */
export function runtimeHandle(run: Run, type: number, runtime: number): Value {
  const close = () => run.world.close(runtime);
  return new Resource(run.newId(), type, BigInt(runtime), close) as unknown as Value;
}

/**
 * The program's job server (§14, runtime.ista `_serve`), which lowering adds to a program that
 * delegates, and the type of the runtime handle it is given, its one parameter's; none in a program
 * that delegates nothing.
 */
export function jobServerOf(
  program: Pick<RunTables, 'purpose' | 'functions'>,
): { readonly serve: number; readonly runtime: number } | undefined {
  const { purpose } = program;
  const serve = purpose.kind === 'program' ? purpose.jobServer : undefined;
  if (serve === undefined) {
    return undefined;
  }
  const handle = frameOf(program, serve)?.registers[0]?.type;
  return handle?.kind === 'named'
    ? { serve, runtime: handle.type }
    : unreachable('A job server takes its runtime handle.');
}

/** The number of the runtime `runtime`, a resource `open` made, names. */
function numberOf(runtime: Value): number {
  const { payload } = runtime as unknown as Resource;
  return typeof payload === 'bigint' ? Number(payload) : unreachable('A runtime holds its number.');
}
