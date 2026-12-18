/**
 * What a server and every tab share: one build of the app, and how a runtime deploys it.
 *
 * - **A build** is two `ista build`s of the app (node.ts): the whole program, which the server
 *   and every tab deploy alike, and its wiring, whose interface holds the `app` constant
 *   (contract/app.ista) with its start keys. Read from their interfaces once (`buildOf`), so nothing
 *   else reads an interface: a Node host reads them from disk, a page bundles them.
 * - **A world** deploys it over a store, on a clock and numbering its calls from an id source, all
 *   the caller's: the scenario's are fixed so its runs repeat, a page's are its own. Ids never come
 *   from the clock, so a clock standing still still numbers every call apart.
 * - A build's externs are bound whole: a run binds every extern its program declares, so what binds
 *   only some starts from `refusingExterns`, every other extern throwing if reached.
 */

import type { Clock } from 'istalang/clock';
import { decodeJson } from 'istalang/json';
import type { LiveProgram, LiveStart } from 'istalang/live';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { InstanceStore } from 'istalang/store';
import type { AppSlots } from '../contract.ts';

/** The qualified name of the app's `app` constant in the wiring's interface. */
const APP_CONSTANT = '/pkg/app.app';

export interface Build {
  readonly live: LiveProgram;
  /** The key of every extern of the whole program. */
  readonly externs: readonly string[];
  readonly app: AppSlots;
}

/** What `ista build --interface` writes, as far as a host reads it. */
interface InterfaceFile {
  readonly body: {
    readonly externs: readonly { readonly key: string }[];
    readonly constants?: Readonly<Record<string, { readonly value: unknown }>>;
  };
}

/** The build of `live`, the whole program, from the interfaces its two builds wrote. */
export function buildOf(live: LiveProgram, whole: unknown, wiring: unknown): Build {
  const app = (wiring as InterfaceFile).body.constants?.[APP_CONSTANT];
  if (app === undefined) {
    throw new Error(`The wiring build exports no constant ${APP_CONSTANT}.`);
  }
  return {
    live,
    externs: (whole as InterfaceFile).body.externs.map(({ key }) => key),
    app: app.value as AppSlots,
  };
}

/** What a host binds a program's externs to, by key. */
export type HostExterns = NonNullable<LiveStart['externs']>;

/**
 * Where an app mounts the contract package: an extern's key names its module by the importing root's
 * mount (spec §13.2), so the host finds the contract's externs at this mount, and an app mounts the
 * contract there.
 */
const CONTRACT = '/lib/contract/';

/**
 * `byName`'s answers keyed as `build` names its externs, each by its qualified name: a contract
 * extern's (`places.place`) under the contract's mount, an app's installation data (`/pkg/…`) as its
 * whole name. A name the build declares no extern of is left out: its app reaches none.
 */
export function externsByName(
  build: Build,
  byName: Readonly<Record<string, HostExterns[string]>>,
): HostExterns {
  const named = (key: string, name: string) =>
    key === name || key.startsWith(`${name.startsWith('/') ? name : CONTRACT + name}(`);
  return Object.fromEntries(
    Object.entries(byName).flatMap(([name, answer]) => {
      const key = build.externs.find((each) => named(each, name));
      return key === undefined ? [] : [[key, answer]];
    }),
  );
}

/** Every extern of `build` throwing if reached, naming `who` reached it. */
export const refusingExterns = (build: Build, who: string): HostExterns =>
  Object.fromEntries(
    build.externs.map((key) => [
      key,
      () => {
        throw new Error(`${who} reached ${key}, which isn't bound for it.`);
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

/**
 * What the function `key` gives `args`, started live on `world`'s clock and seed with `externs`, as
 * JSON (a query, a page's `load`, a rule). A start that doesn't finish is a broken app, thrown.
 */
export async function startLive(
  world: World,
  key: string,
  args: readonly unknown[],
  externs: HostExterns,
): Promise<unknown> {
  const ended = await world.build.live.start({
    function: key,
    arguments: args,
    externs,
    clock: world.clock,
    seed: world.seed,
  });
  if (ended.kind !== 'finished') {
    throw new Error(`${key} ended ${ended.kind}.`);
  }
  return decodeJson(ended.text);
}
