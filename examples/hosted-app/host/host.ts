/**
 * The execution host (messaging-design.md §4): one build's instances over a store, the same on the
 * server and in a browser, which differ only in their store, their link and the externs the
 * platform binds. Its whole surface is starting a slot, routing a message and listening at a name.
 *
 * - **Driven by activations** (`DeployedProgram.activate`), never a live `Runtime.open`: only an
 *   activation calls a start in a spawned instance by name, which is how a message reaches a view.
 *   A message is delivered as a call of the app's `deliver` start (contract/mailbox.ista).
 * - **One activation at a time**, host-wide: simpler than a lease per instance, and an activation
 *   of a parent runs what it spawns, so two activations never race over one child.
 * - **The host's externs decide at the call and act after the commit** (externs.ts): an
 *   activation's store batch is written when it returns, so what its segments sent leaves only
 *   then, and a failed activation leaves nothing.
 * - **Timers and watchers** are derived from each instance's committed state after each activation,
 *   and from the store at creation, so work persisted before a restart resumes; nothing about them
 *   is stored.
 * - Known limit: a crash between an activation's commit and applying what its externs recorded
 *   loses those messages (at most once across a crash). Keeping them would need the outbox in the
 *   commit, the runtime's to offer.
 */

import type { Clock } from 'istalang/clock';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { InstanceStore } from 'istalang/store';
import type { Build } from './build.ts';
import { type Deployed, type HostExterns, hostExterns } from './externs.ts';
import type { Envelope, Link } from './link/link.ts';
import { turns } from './turns.ts';
import { waking } from './waking.ts';

type Call = NonNullable<NonNullable<Parameters<Deployed['activate']>[1]>['call']>;

export interface HostOptions {
  readonly build: Build;
  readonly store: InstanceStore;
  readonly clock: Clock;
  /** The secret seed of the runtime's random values, 32 bytes. */
  readonly seed: Uint8Array;
  /** The platform's externs, by key; the host adds its own and refuses every other. */
  readonly externs: HostExterns;
  readonly link: Link;
  /** Hears what went wrong in an instance or a message, which the host goes on past. */
  readonly failed: (instance: string, message: string) => void;
}

export interface Host {
  /** The build's `app` constant, every function in it as its start key. */
  readonly app: Readonly<Record<string, unknown>>;
  /** Runs the start `key` in the context `name`, made if new, with JSON `args`. */
  readonly start: (name: string, key: string, args: readonly unknown[]) => Promise<void>;
  /** Routes `envelope`: to an endpoint listening at its name, an instance here, or the link. */
  readonly send: (envelope: Envelope) => void;
  /** Has `handler` take what is sent to `address`; gives its removal. */
  readonly listen: (address: string, handler: (envelope: Envelope) => void) => () => void;
  /** Whether the store holds the instance. */
  readonly has: (name: string) => boolean;
  /** Resolves once no activation runs or waits its turn. */
  readonly idle: () => Promise<void>;
}

export function createHost(options: HostOptions): Host {
  const { build, store, clock, externs, link, failed } = options;
  const { runtime, program } = deployed(options);
  const deliver = deliverOf(build);
  const elsewhere = link.moving?.runsElsewhere ?? (() => false);
  const bound = hostExterns(program.tables, { platform: externs, send, moving: link.moving });
  const endpoints = new Map<string, (envelope: Envelope) => void>();
  const queue = turns(failed);
  const has = (name: string) => store.readSnapshot(name) !== undefined;

  const activate = (name: string, call?: Call): Promise<void> =>
    queue.take(name, async () => {
      bound.discard();
      const { spawned, ended, answers } = await program.activate(name, {
        externs: bound.externs,
        ...(call && { call }),
      });
      const panicked = (instance: string) => runtime.inspect(instance).state.kind === 'panicked';
      for (const effect of bound.take(panicked)) {
        effect();
      }
      for (const answer of answers) {
        if (answer.kind === 'panicked') {
          failed(name, answer.message);
        }
      }
      [name, ...spawned].forEach(wakes.stand);
      wakes.ended(ended);
    });
  const wakes = waking({
    inspect: runtime.inspect,
    clock,
    elsewhere,
    // An instance gone from the store (a browser forgot a retired view) has nothing to wake.
    wake: (name) => has(name) && activate(name),
  });

  function send(envelope: Envelope): void {
    const { to, ...message } = envelope;
    const endpoint = endpoints.get(to);
    if (endpoint !== undefined) {
      endpoint(envelope);
    } else if (has(to) && !elsewhere(to)) {
      activate(to, { id: crypto.randomUUID(), start: deliver, arguments: [message] });
    } else {
      link.carry(envelope);
    }
  }

  for (const name of store.instances()) {
    queue.take(name, async () => wakes.stand(name));
  }
  return {
    app: build.app,
    start: (name, key, args) =>
      activate(name, { id: crypto.randomUUID(), start: key, arguments: args, create: true }),
    send,
    listen: (address, handler) => {
      endpoints.set(address, handler);
      return () => endpoints.delete(address);
    },
    has,
    idle: queue.idle,
  };
}

/** A runtime over the host's store, and the build deployed to it. */
function deployed({ build, store, clock, seed, failed }: HostOptions) {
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

/** The key of the start the build's app delivers messages through (contract/mailbox.ista). */
function deliverOf(build: Build): string {
  const { deliver } = build.app as { readonly deliver?: unknown };
  if (typeof deliver !== 'string') {
    throw new Error("The build's app has no `deliver` start: is it an App of the contract?");
  }
  return deliver;
}
