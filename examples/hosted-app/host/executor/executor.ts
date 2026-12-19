/**
 * The executor: runs the instances of several apps' builds over one store, the same on the server
 * and in a browser (messaging-design.md §4). Instances talk only by messages; a message for an
 * instance this side doesn't run is forwarded to the other side.
 *
 * - **Instances run by activation** (`DeployedProgram.activate`), one at a time: only an activation
 *   calls a start in a spawned instance by name, which is how a message reaches a view, and one at a
 *   time means a parent's activation, which runs what it spawns, never races another over a child.
 * - **A message is a call of the contract's `deliver` start** (contract/mailbox.ista), one per message,
 *   into the program the instance runs, which the runtime knows (`programOf`); a new context runs the
 *   program of the app the caller names.
 * - **What instances do through the host's externs leaves once their activation committed**
 *   (externs.ts), so a failed activation leaves nothing.
 * - **Timers and awaited ends wake instances** (wakeups.ts), read from committed states: at creation
 *   for what the store holds (a browser's views across a reload), and for what it adopts.
 * - Known limit: a crash between an activation's commit and its effects loses those effects
 *   (messages are at most once across a crash); keeping them needs the runtime to commit them.
 */

import type { Clock } from 'istalang/clock';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { RemovableStore } from 'istalang/store';
import type { Build } from '../build/build.ts';
import { type BindOptions, bindExterns, type Deployed, type HostExterns } from './externs.ts';
import type { Message, MovedViews } from './messages.ts';
import { isWithin } from './names.ts';
import { wakeups } from './wakeups.ts';

export interface ExecutorOptions {
  /** Each installed app's build, by the app's name. */
  readonly builds: ReadonlyMap<string, Build>;
  readonly store: RemovableStore;
  readonly clock: Clock;
  /** The secret seed of the runtime's random values, 32 bytes. */
  readonly seed: Uint8Array;
  /** The platform's externs of each app, by key. */
  readonly externs: (app: string) => HostExterns;
  /** Takes a message for an instance this side doesn't run. */
  readonly forward: (message: Message) => void;
  /** The server's moved views; a browser moves nothing. */
  readonly movedViews?: MovedViews;
  /** Hears what failed, which the executor goes on past. */
  readonly failed: (instance: string, reason: string) => void;
}

export interface Executor {
  /** Runs the start `key` of `app`'s build in the context `name`, made if new; resolves once it ran. */
  readonly start: (
    app: string,
    name: string,
    key: string,
    args: readonly unknown[],
  ) => Promise<void>;
  /** Sends a message: to a listener of its name, an instance here, or the other side. */
  readonly send: (message: Message) => void;
  /** Has `listener` take the messages sent to `name`; gives its removal. */
  readonly listen: (name: string, listener: (message: Message) => void) => () => void;
  readonly has: (name: string) => boolean;
  /** Takes in the instance `name` from its snapshot, which runs here from then on. */
  readonly adopt: (name: string, snapshot: string) => void;
  /** Lets go of the instance `name` and every instance it spawned: their snapshots dropped, nothing of them woken again. */
  readonly forget: (name: string) => void;
  /** Resolves once nothing runs or waits to. */
  readonly idle: () => Promise<void>;
  /** Whether something runs or waits to. */
  readonly busy: () => boolean;
}

type Call = NonNullable<NonNullable<Parameters<Deployed['activate']>[1]>['call']>;

export function createExecutor(options: ExecutorOptions): Executor {
  const { store, forward, movedViews, failed } = options;
  const runtime = runtimeOf(options);
  const moved = movedViews?.has ?? (() => false);
  const has = (name: string) => store.readSnapshot(name) !== undefined;
  // A parent retiring its child: the server takes a moved view off its person's list; a side that
  // moved nothing (a browser) lets go of the instance here (a view's modal).
  const retire = (view: string) => (movedViews ? movedViews.retire(view) : held.forget(view));
  const apps = deployedApps(runtime, options, { send, movedViews, retire });
  const appNamed = (app: string) => [...apps.values()].find((each) => each.app === app);
  const appOf = (name: string) => (has(name) ? apps.get(runtime.programOf(name).hash) : undefined);
  const listeners = new Map<string, (message: Message) => void>();
  const queue = inSequence((name, error) => failed(name, String(error)));
  const activate = (name: string, call?: Call, app?: InstalledApp): Promise<void> =>
    queue.run(name, async () => {
      const { program, bound } = installed(app ?? appOf(name), name);
      bound.clearOutbox();
      const ran = await program.activate(name, { externs: bound.externs, ...(call && { call }) });
      const panicked = (instance: string) => runtime.inspect(instance).state.kind === 'panicked';
      for (const effect of bound.takeOutbox(panicked)) {
        effect();
      }
      // A panic a call hears comes back in its answer; the runtime reports the rest itself.
      for (const answer of ran.answers.filter((each) => each.kind === 'panicked')) {
        failed(name, answer.message);
      }
      [name, ...ran.spawned].forEach(wakes.arm);
      wakes.wakeAwaitersOf(ran.ended);
    });
  const wakes = wakeups({ runtime, clock: options.clock, moved, wake: (name) => activate(name) });

  function send(message: Message): void {
    const { to, ...delivered } = message;
    const listener = listeners.get(to);
    if (listener !== undefined) {
      listener(message);
    } else if (has(to) && !moved(to)) {
      activate(to, { id: crypto.randomUUID(), start: DELIVER, arguments: [delivered] });
    } else {
      forward(message);
    }
  }

  const held = holding(store, wakes);
  store.instances().forEach(wakes.arm);
  return {
    start: (app, name, key, args) =>
      activate(
        name,
        { id: crypto.randomUUID(), start: key, arguments: args, create: true },
        appNamed(app),
      ),
    send,
    listen: (name, listener) => {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
    has,
    ...held,
    idle: queue.idle,
    busy: queue.busy,
  };
}

/** Taking instances in and letting them go, the store and what wakes them changed together. */
function holding(
  store: RemovableStore,
  wakes: ReturnType<typeof wakeups>,
): Pick<Executor, 'adopt' | 'forget'> {
  return {
    adopt: (name, snapshot) => {
      store.writeSnapshots(new Map([[name, snapshot]]));
      wakes.arm(name);
    },
    forget: (name) => {
      for (const each of store.instances().filter((instance) => isWithin(instance, name))) {
        wakes.disarm(each);
        store.remove(each);
      }
    },
  };
}

/** `app`, the installed app `name` runs, or a refusal when it runs none. */
function installed<App>(app: App | undefined, name: string): App {
  if (app === undefined) {
    throw new Error(`${name} runs no installed app's build.`);
  }
  return app;
}

/** An installed app: its build deployed, and its externs bound. */
type InstalledApp = ReturnType<typeof deployedApps> extends Map<string, infer App> ? App : never;

/** Each app's build deployed to `runtime`, its externs bound, by its program's hash. */
function deployedApps(
  runtime: ReturnType<typeof runtimeOf>,
  { builds, externs }: ExecutorOptions,
  own: Pick<BindOptions, 'send' | 'movedViews' | 'retire'>,
) {
  return new Map(
    [...builds].map(([app, build]) => {
      const program = runtime.deploy(build.program.compiled);
      const bound = bindExterns(program.tables, { ...own, platform: externs(app), app });
      return [program.hash, { app, program, bound }] as const;
    }),
  );
}

/** Work run one piece at a time, in order; a failure is reported, never thrown on. */
function inSequence(failed: (name: string, error: unknown) => void) {
  let last = Promise.resolve();
  let waiting = 0;
  return {
    run: (name: string, work: () => Promise<void>): Promise<void> => {
      waiting += 1;
      last = last
        .then(work)
        .catch((error: unknown) => failed(name, error))
        .finally(() => {
          waiting -= 1;
        });
      return last;
    },
    /** Whether a piece runs or waits to. */
    busy: () => waiting > 0,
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

/** A runtime over the store. */
function runtimeOf({ store, clock, seed, failed }: ExecutorOptions) {
  return createRuntime({
    natives: stdNatives,
    store,
    clock,
    seed,
    reports: {
      logs: () => undefined,
      panicked: (instance, panic) => failed(instance, panic.message),
    },
  });
}

/** The start every message is delivered through (contract/mailbox.ista), in every app's build. */
const DELIVER = '/lib/contract/mailbox.deliver(/lib/contract/mailbox.Message)';
