/**
 * Work entering a world's instances (§17.1, §17.3): an instance spawned, a live run's call into a
 * context, and a host's.
 *
 * - **Spawns** are made as the parent's segment commits (§14), with a seed the parent draws, so a
 *   segment run again spawns alike; a scoped world runs what it spawns (residents.ts).
 * - **Calls into a context** make it if new, as the caller's program and options say. A live run's
 *   call into a context of another program is answered at once with that; a host's is refused.
 * - A call's answer leaves the context at its commit, a discarded segment's never; how the context
 *   ended answers a call still running as it ends. A host's call is answered through what the
 *   snapshot keeps of it (host-answers.ts).
 */

import { copied } from '../../../definition/values/replacing.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { Answer } from '../../instance-state.ts';
import { instanceSeed, seedBytes } from '../../random-draws.ts';
import { Refusal } from '../../refusal.ts';
import type { ContextCallEnd, InvocationEnd } from '../../run/instances/instances.ts';
import type { HostCallInto } from '../../run/instances/invocations.ts';
import type { Spawning } from '../../run/instances/world.ts';
import type { Run } from '../../run/run.ts';
import type { HostBinding } from '../binding.ts';
import { hostAnswer } from './host-answers.ts';
import {
  type CallInto,
  type CallingProgram,
  invocationOf,
  invoking,
  type Resident,
  type WorldProgram,
  withdrawing,
} from './resident.ts';
import type { Residents } from './residents.ts';

/** What work entering instances needs of its world. */
export interface CallsIntoSeams {
  readonly residents: Residents;
  readonly binding: Pick<HostBinding, 'seed' | 'clock'>;
  /** The program `run` runs, a resident's or a live run's. */
  readonly programOf: (run: Run) => WorldProgram;
  /** The resident `run` is the run of; none for a live run. */
  readonly residentOfRun: (run: Run) => Resident | undefined;
  /** Where the answers of the host's calls go. */
  readonly heard: (answer: Answer) => void;
}

export class CallsInto {
  readonly #seams: CallsIntoSeams;

  constructor(seams: CallsIntoSeams) {
    this.#seams = seams;
  }

  /** Spawns `closure` as an instance of `parent`'s (§17.1); its name. */
  spawn(parent: Run, closure: Value, { options, encoder }: Spawning): string {
    const { residents, binding, programOf, residentOfRun } = this.#seams;
    parent.instance.spawned += 1;
    const name = `${parent.instance.name}/${parent.instance.spawned}`;
    const sent = copied(closure);
    const owner = residentOfRun(parent);
    residents.spawning(name);
    // Drawn as it spawns, in the parent's segment, so a segment run again spawns it alike (§14).
    const seed = parent.draw().subarray(0, seedBytes);
    const started = () => {
      residents.adopt(name);
      const crashEveryAwait = options.crashEveryAwait ?? owner?.crashEveryAwait ?? false;
      const lineage = [parent.instance.name, ...parent.instance.lineage];
      const made = { name, program: programOf(parent), seed, lineage, crashEveryAwait };
      const child = residents.made(made);
      child.encoder = encoder;
      child.terminatesOnPanic = options.terminatesOnPanic === true;
      child.unstarted = true;
      owner?.spawned.push(name);
      child.feed(child.starting(sent), binding.clock.now(), { kind: 'start', call: sent });
    };
    if (owner === undefined) {
      started();
    } else {
      owner.effects.push(started);
    }
    return name;
  }

  /**
   * Makes `into` in the context `key`, made as `calling` says if new; `answer` is told how it
   * ended as the context commits, or at once when the context runs another program. What
   * withdraws the call, which a job loop's calls are as their loop stops.
   */
  invoke(
    calling: CallingProgram,
    key: string,
    into: CallInto,
    answer: (end: ContextCallEnd) => void,
  ): () => void {
    const context = this.#contextOf(calling, key);
    if (context.program.hash !== calling.program.hash) {
      answer({ kind: 'otherProgram', instance: key });
      return () => undefined;
    }
    return this.#invoked(context, into, (end) => {
      if (end.kind === 'returned') {
        const crossed = { ...end, value: copied(end.value) };
        context.effects.push(() => answer(crossed));
      } else {
        context.endings.push(() => answer(end));
      }
    });
  }

  /**
   * Makes the host's call `into` in the context `key`, made as `calling` says if new, its answer
   * heard as the context commits it; refused in a context of another program.
   */
  fromHost(calling: CallingProgram, key: string, into: CallInto & { host: HostCallInto }): void {
    const context = this.#contextOf(calling, key);
    if (context.program.hash !== calling.program.hash) {
      throw new Refusal('otherProgram', `The context '${key}' runs another program.`);
    }
    this.#invoked(context, into, hostAnswer(context, into.host, this.#seams.heard));
  }

  /** The context `key`, held, read from the store, or made as `calling` says. */
  #contextOf({ program, options }: CallingProgram, key: string): Resident {
    const { residents, binding } = this.#seams;
    return (
      residents.held(key) ??
      residents.made({
        name: key,
        program,
        seed: instanceSeed(binding.seed, { kind: 'context', key }),
        crashEveryAwait: options.crashEveryAwait ?? false,
      })
    );
  }

  /** Feeds `context` the call `into`, `answered` told how it ended; what withdraws it. */
  #invoked(context: Resident, into: CallInto, answered: (end: InvocationEnd) => void): () => void {
    const { clock } = this.#seams.binding;
    const sent = { ...into, closure: copied(into.closure), passed: into.passed.map(copied) };
    const replay = { kind: 'invocation', call: sent.closure, passed: sent.passed } as const;
    const invocation = invocationOf(sent, answered);
    context.feed(invoking(sent, invocation), clock.now(), replay);
    return () => context.feed(withdrawing(invocation), clock.now());
  }
}
