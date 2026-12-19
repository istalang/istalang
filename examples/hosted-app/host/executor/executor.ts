/**
 * The executor: runs one app build's ista instances over a store, the same on the server and in a
 * browser (messaging-design.md §4). Instances talk only by messages; a message for an instance this
 * side doesn't run is forwarded to the other side.
 *
 * - **Instances run by activation** (`DeployedProgram.activate`), one at a time: only an activation
 *   calls a start in a spawned instance by name, which is how a message reaches a view, and one at a
 *   time means a parent's activation, which runs what it spawns, never races another over a child.
 * - **A message is a call of the app's `deliver` start** (contract/mailbox.ista), one per message.
 * - **What instances do through the host's externs leaves once their activation committed**
 *   (externs.ts), so a failed activation leaves nothing.
 * - **Timers and awaited ends wake instances** (wakeups.ts), read from committed states, so work
 *   persisted before a restart resumes.
 * - Known limit: a crash between an activation's commit and its effects loses those effects
 *   (messages are at most once across a crash); keeping them needs the runtime to commit them.
 */

import type { Clock } from 'istalang/clock';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { InstanceStore } from 'istalang/store';
import type { Build } from '../build/build.ts';
import { bindExterns, type Deployed, type HostExterns } from './externs.ts';
import type { Message, MovedViews } from './messages.ts';
import { wakeups } from './wakeups.ts';

export interface ExecutorOptions {
  readonly build: Build;
  readonly store: InstanceStore;
  readonly clock: Clock;
  /** The secret seed of the runtime's random values, 32 bytes. */
  readonly seed: Uint8Array;
  /** The platform's externs, by key. */
  readonly externs: HostExterns;
  /** Takes a message for an instance this side doesn't run. */
  readonly forward: (message: Message) => void;
  /** The server's moved views; a browser moves nothing. */
  readonly movedViews?: MovedViews;
  /** Hears what failed, which the executor goes on past. */
  readonly failed: (instance: string, reason: string) => void;
}

export interface Executor {
  /** The build's `app` constant, every function in it as its start key. */
  readonly app: Readonly<Record<string, unknown>>;
  /** Runs the start `key` in the context `name`, made if new; resolves once it ran. */
  readonly start: (name: string, key: string, args: readonly unknown[]) => Promise<void>;
  /** Sends a message: to a listener of its name, an instance here, or the other side. */
  readonly send: (message: Message) => void;
  /** Has `listener` take the messages sent to `name`; gives its removal. */
  readonly listen: (name: string, listener: (message: Message) => void) => () => void;
  readonly has: (name: string) => boolean;
  /** Resolves once nothing runs or waits to. */
  readonly idle: () => Promise<void>;
}

type Call = NonNullable<NonNullable<Parameters<Deployed['activate']>[1]>['call']>;

export function createExecutor(options: ExecutorOptions): Executor {
  const { build, store, externs, forward, movedViews, failed } = options;
  const { runtime, program } = deployed(options);
  const deliver = deliverKeyOf(build);
  const moved = movedViews?.has ?? (() => false);
  const has = (name: string) => store.readSnapshot(name) !== undefined;
  const bound = bindExterns(program.tables, { platform: externs, send, movedViews });
  const listeners = new Map<string, (message: Message) => void>();
  const queue = inSequence((name, error) => failed(name, String(error)));

  const activate = (name: string, call?: Call): Promise<void> =>
    queue.run(name, async () => {
      bound.clearOutbox();
      const ran = await program.activate(name, { externs: bound.externs, ...(call && { call }) });
      const panicked = (instance: string) => runtime.inspect(instance).state.kind === 'panicked';
      for (const effect of bound.takeOutbox(panicked)) {
        effect();
      }
      // A panic a call hears comes back in its answer; the runtime reports the rest itself.
      for (const answer of ran.answers) {
        if (answer.kind === 'panicked') {
          failed(name, answer.message);
        }
      }
      [name, ...ran.spawned].forEach(wakes.arm);
      wakes.wakeAwaitersOf(ran.ended);
    });
  // A timer of an instance a browser has since forgotten wakes nothing.
  const wakes = wakeups({
    runtime,
    clock: options.clock,
    moved,
    wake: (name) => has(name) && activate(name),
  });

  function send(message: Message): void {
    const { to, ...delivered } = message;
    const listener = listeners.get(to);
    if (listener !== undefined) {
      listener(message);
    } else if (has(to) && !moved(to)) {
      activate(to, { id: crypto.randomUUID(), start: deliver, arguments: [delivered] });
    } else {
      forward(message);
    }
  }

  store.instances().forEach(wakes.arm);
  return {
    app: build.app,
    start: (name, key, args) =>
      activate(name, { id: crypto.randomUUID(), start: key, arguments: args, create: true }),
    send,
    listen: (name, listener) => {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
    has,
    idle: queue.idle,
  };
}

/** Work run one piece at a time, in order; a failure is reported, never thrown on. */
function inSequence(failed: (name: string, error: unknown) => void) {
  let last = Promise.resolve();
  return {
    run: (name: string, work: () => Promise<void>): Promise<void> => {
      last = last.then(work).catch((error: unknown) => failed(name, error));
      return last;
    },
    /** Resolves once nothing runs or waits to. */
    idle: async (): Promise<void> => {
      for (let seen = last; ; seen = last) {
        // biome-ignore lint/performance/noAwaitInLoops: a piece of work may queue another.
        await seen;
        if (seen === last) {
          return;
        }
      }
    },
  };
}

/** A runtime over the store, and the build deployed to it. */
function deployed({ build, store, clock, seed, failed }: ExecutorOptions) {
  const runtime = createRuntime({
    natives: stdNatives,
    store,
    clock,
    seed,
    reports: {
      logs: () => undefined,
      panicked: (instance, panic) => failed(instance, panic.message),
    },
  });
  return { runtime, program: runtime.deploy(build.program.compiled) };
}

/** The key of the start the app delivers messages through (contract/mailbox.ista). */
function deliverKeyOf(build: Build): string {
  const { deliver } = build.app as { readonly deliver?: unknown };
  if (typeof deliver !== 'string') {
    throw new Error("The build's app has no `deliver` start: is it an App of the contract?");
  }
  return deliver;
}
