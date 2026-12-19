/**
 * What a server and every tab share: one build of the app, and how a runtime deploys it.
 *
 * - **A build** is two `ista build`s of the app (node.ts): the whole program, which the server
 *   and every tab deploy alike, and its wiring, whose interface holds the constants a host reads
 *   (views.ista's `doors`, the bridge's; the app's `app`, the platform's) with their start keys.
 *   Read from their interfaces once (`buildOf`), so nothing else reads an interface: a Node host
 *   reads them from disk, a page bundles them.
 * - **A world** deploys it over a store, on a clock and numbering its calls from an id source, all
 *   the caller's: the scenario's are fixed so its runs repeat, a page's are its own. Ids never come
 *   from the clock, so a clock standing still still numbers every call apart.
 */

import type { Clock } from 'istalang/clock';
import type { LiveProgram, LiveStart } from 'istalang/live';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { InstanceStore } from 'istalang/store';

/** The views' doors (appkit/views.ista `Doors`): into the showing code, and into a copy. */
interface Doors {
  readonly deliver: string;
  readonly feed: string;
}

export interface Build {
  readonly live: LiveProgram;
  /** The key of every extern of the whole program. */
  readonly externs: readonly string[];
  readonly doors: Doors;
  /** The wiring's constants, by qualified name. */
  readonly constants: Readonly<Record<string, unknown>>;
}

/** What `ista build --interface` writes, as far as a host reads it. */
interface InterfaceFile {
  readonly body: {
    readonly externs: readonly { readonly key: string }[];
    readonly constants?: Readonly<Record<string, { readonly value: unknown }>>;
  };
}

/** The wiring's constant `name`. */
export function constantOf({ constants }: Pick<Build, 'constants'>, name: string): unknown {
  if (!(name in constants)) {
    throw new Error(`The wiring build exports no constant ${name}.`);
  }
  return constants[name];
}

/** The build of `live`, the whole program, from the interfaces its two builds wrote. */
export function buildOf(live: LiveProgram, whole: unknown, wiring: unknown): Build {
  const written = Object.entries((wiring as InterfaceFile).body.constants ?? {});
  const constants = Object.fromEntries(written.map(([name, { value }]) => [name, value]));
  return {
    live,
    externs: (whole as InterfaceFile).body.externs.map(({ key }) => key),
    doors: constantOf({ constants }, '/lib/appkit/views.doors') as Doors,
    constants,
  };
}

/** The key of `build`'s one extern whose key includes `part`. */
export function externKey(build: Build, part: string): string {
  const key = build.externs.find((each) => each.includes(part));
  if (key === undefined) {
    throw new Error(`The build has no extern ${part}.`);
  }
  return key;
}

/** What a host binds a program's externs to, by key. */
export type HostExterns = NonNullable<LiveStart['externs']>;

/**
 * Every extern of `build` throwing if reached: a run binds every extern its program declares, so
 * what may reach none of them (a tab, a pure rule) binds them to this.
 */
export const refusingExterns = (build: Build, who: string): HostExterns =>
  Object.fromEntries(
    build.externs.map((key) => [
      key,
      () => {
        throw new Error(`${who} reached ${key}, which only the server binds.`);
      },
    ]),
  );

export interface World {
  readonly build: Build;
  readonly clock: Clock;
  /** The next id of a call or a context, never one given before. */
  readonly nextId: () => number;
  /** The secret seed of a runtime's random values, 32 bytes. */
  readonly seed: Uint8Array;
}

/** An id source counting from 1: a world's `nextId`. */
export function idCounter(): () => number {
  let last = 0;
  return () => {
    last += 1;
    return last;
  };
}

/** A runtime over `store` with `world`'s build deployed. */
export const deploy = (world: World, store: InstanceStore) =>
  createRuntime({ natives: stdNatives, store, clock: world.clock, seed: world.seed }).deploy(
    world.build.live.compiled,
  );
