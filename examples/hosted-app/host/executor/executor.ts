/**
 * The executor: runs the instances of several apps' builds over one store, the same on the server
 * and in a browser (messaging-design.md §4). Instances talk only by messages; a message for an
 * instance this side doesn't run is forwarded to the other side.
 *
 * - **Instances run by activation,** through the package's host (`istalang/host`), which takes the
 *   turns and plans the wakes. All of them take turns together, one activation at a time: an app's
 *   externs keep one outbox for all its instances, so two at once would mix their effects.
 * - **A message is a call of the contract's `deliver` start** (contract/mailbox.ista), one per message,
 *   into the program the instance runs, which the runtime knows (`programOf`); a new context runs the
 *   program of the app the caller names.
 * - **What instances do through the host's externs leaves once their activation committed**
 *   (externs.ts), so a failed activation leaves nothing.
 * - **Timers and awaited ends wake instances,** planned at creation for what the store holds (a
 *   browser's views across a reload), and for what it adopts; a view moved away is the other
 *   side's to wake.
 * - **A failed wake isn't tried again:** it is reported, and the executor goes on past it.
 * - Known limit: a crash between an activation's commit and its effects loses those effects
 *   (messages are at most once across a crash); keeping them needs the runtime to commit them.
 */

import type { Clock } from 'istalang/clock';
import { Host } from 'istalang/host';
import type { RemovableStore } from 'istalang/store';
import type { Build } from '../build/build.ts';
import { type BindOptions, bindExterns, type HostExterns } from './externs.ts';
import type { Message, MovedViews } from './messages.ts';
import { isWithin } from './names.ts';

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

type Call = NonNullable<NonNullable<Parameters<Host['activate']>[1]>['call']>;

export function createExecutor(options: ExecutorOptions): Executor {
  const { store, forward, movedViews, failed } = options;
  const moved = movedViews?.has ?? (() => false);
  // A parent retiring its child: a moved view off its list (server), else let go of here (a modal).
  const retire = (view: string) => (movedViews ? movedViews.retire(view) : held.forget(view));
  const apps = installedApps(options, { send, movedViews, retire });
  const host: Host = hostOf(options, (hash, name) => installed(apps.get(hash), name));
  const appNamed = (app: string) => [...apps.values()].find((each) => each.app === app);
  const listeners = new Map<string, (message: Message) => void>();
  /** Activates `name`, on `app`'s build if it is new; a failure is reported, never thrown on. */
  const activate = (name: string, call?: Call, app?: InstalledApp): Promise<void> =>
    host
      .activate(name, { ...(call && { call }), ...(app && { program: deployedIn(host, app) }) })
      .then(
        () => undefined,
        (error: unknown) => failed(name, String(error)),
      );

  function send(message: Message): void {
    const { to, ...delivered } = message;
    const listener = listeners.get(to);
    if (listener !== undefined) {
      listener(message);
    } else if (host.has(to) && !moved(to)) {
      activate(to, { id: crypto.randomUUID(), start: DELIVER, arguments: [delivered] });
    } else {
      forward(message);
    }
  }

  const held = holding(store, host);
  for (const each of store.instances()) {
    host.arm(each);
  }
  return {
    start: (app, name, key, args) => {
      const found = appNamed(app);
      if (found === undefined && !host.has(name)) {
        failed(name, `${name} runs no installed app's build.`);
        return Promise.resolve();
      }
      return activate(
        name,
        { id: crypto.randomUUID(), start: key, arguments: args, create: true },
        found,
      );
    },
    send,
    listen: (name, listener) => {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
    has: (name) => host.has(name),
    ...held,
    idle: () => host.idle(),
    busy: () => host.busy(),
  };
}

/** Taking instances in and letting them go, the store and what wakes them changed together. */
function holding(store: RemovableStore, host: Host): Pick<Executor, 'adopt' | 'forget'> {
  return {
    adopt: (name, snapshot) => {
      store.writeSnapshots(new Map([[name, snapshot]]));
      host.arm(name);
    },
    forget: (name) => {
      for (const each of store.instances().filter((instance) => isWithin(instance, name))) {
        host.disarm(each);
        store.remove(each);
      }
    },
  };
}

/**
 * The package's host of the builds, in their order: every instance in one group of turns, a moved
 * view left to the other side, and what an activation's externs did let out once it committed.
 */
function hostOf(
  { builds, store, clock, seed, movedViews, failed }: ExecutorOptions,
  appOf: (hash: string, name: string) => InstalledApp,
): Host {
  const host: Host = new Host({
    programs: [...builds.values()].map((build) => build.program.compiled),
    store,
    clock,
    seed,
    // Asked for at each activation, so it is where one begins: what a failed one left is dropped.
    externs: (program) => {
      const { bound } = appOf(program.hash, program.hash);
      bound.clearOutbox();
      return bound.externs;
    },
    turnOf: () => 'every instance',
    ...(movedViews && { elsewhere: movedViews.has }),
    retryAfter: 'never',
    report: {
      frozen: (instance, panic) => failed(instance, panic.message),
      failed: (instance, error) => failed(instance, String(error)),
    },
    ran: (name, ran, program) => {
      const panicked = (instance: string) => host.where(instance).state.kind === 'panicked';
      for (const effect of appOf(program.hash, name).bound.takeOutbox(panicked)) {
        effect();
      }
      // A panic of this activation is told of as the instance freezes; a call into one frozen
      // before hears of it in its answer alone.
      for (const answer of ran.ended.includes(name) ? [] : ran.answers) {
        if (answer.kind === 'panicked') {
          failed(name, answer.message);
        }
      }
    },
  });
  return host;
}

/** `app`, the installed app `name` runs, or a refusal when it runs none. */
function installed<App>(app: App | undefined, name: string): App {
  if (app === undefined) {
    throw new Error(`${name} runs no installed app's build.`);
  }
  return app;
}

/** `app`'s build as `host` deployed it. */
const deployedIn = (host: Host, { hash }: InstalledApp) =>
  installed(
    host.programs.find((each) => each.hash === hash),
    hash,
  );

/** An installed app: its build's hash, and its externs bound. */
interface InstalledApp {
  readonly app: string;
  readonly hash: string;
  readonly bound: ReturnType<typeof bindExterns>;
}

/** Each app's externs bound to its build, by its program's hash. */
function installedApps(
  { builds, externs }: ExecutorOptions,
  own: Pick<BindOptions, 'send' | 'movedViews' | 'retire'>,
): ReadonlyMap<string, InstalledApp> {
  return new Map(
    [...builds].map(([app, build]) => {
      const { hash, tables } = build.program.compiled;
      const bound = bindExterns(tables, { ...own, platform: externs(app), app });
      return [hash, { app, hash, bound }] as const;
    }),
  );
}

/** The start every message is delivered through (contract/mailbox.ista), in every app's build. */
const DELIVER = '/lib/contract/mailbox.deliver(/lib/contract/mailbox.Message)';
