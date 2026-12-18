/**
 * What a server and every tab share: one build of the app, and how a runtime deploys it.
 *
 * - **A build** is two `ista build`s of `leave/app.ista` (server/build-folder.ts): the whole program,
 *   which the server and every tab deploy alike, and its wiring, whose interface names the app's slots
 *   (`app`) and the views' doors (`doors`) with their start keys. Read from their interfaces once,
 *   typed here (`buildOf`), so nothing else reads an interface: a Node host reads them from disk, a
 *   page bundles them.
 * - **A world** deploys it over a store, on a clock and numbering its calls from an id source, all
 *   the caller's: the scenario's are fixed so its runs repeat, a page's are its own. Ids never come
 *   from the clock, so a clock standing still still numbers every call apart.
 */

import type { Clock } from 'istalang/clock';
import type { LiveProgram, LiveStart } from 'istalang/live';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { InstanceStore } from 'istalang/store';
import type { Json } from './wire.ts';

/** A start key: a top-level function a host starts or activates by it. */
type StartKey = string;

/** Who may use a slot (appkit/app.ista `Who<R>`), its roles as the app's role enum encodes. */
export type Who =
  | { readonly _type: 'Everyone' }
  | { readonly _type: 'Roles'; readonly roles: Json };

/** A page of the app's section (appkit/app.ista `Page`). */
interface PageSlot {
  readonly title: string;
  readonly who: Who;
  /** Live: loads the page's props for a viewer. */
  readonly load: StartKey;
  /** Begins the person's copy in the page's context, unless it has. */
  readonly open: StartKey;
}

/** An action, run in a new context for a person (appkit/app.ista `Action`). */
interface ActionSlot {
  readonly title: string;
  readonly description: string;
  readonly who: Who;
  readonly run: StartKey;
}

/** A schedule (appkit/app.ista `Schedule`): a run in a context of its own per occurrence. */
interface ScheduleSlot {
  /** When it runs (appkit/app.ista `When`), which the rules read. */
  readonly when: Json;
  /** Runs one occurrence, given its time. */
  readonly run: StartKey;
}

/**
 * The host's rules over the app's roles and its duties' times (appkit/app.ista `Rules`): the host
 * decides none itself.
 */
interface RuleKeys {
  readonly admits: StartKey;
  readonly settle: StartKey;
  readonly reaches: StartKey;
  readonly occursAfter: StartKey;
  readonly remindAt: StartKey;
}

/** The app's slots, as its `app` constant holds them. */
interface AppSlots {
  readonly title: string;
  readonly pages: Readonly<Record<string, PageSlot>>;
  readonly actions: Readonly<Record<string, ActionSlot>>;
  readonly schedules: Readonly<Record<string, ScheduleSlot>>;
  readonly rules: RuleKeys;
}

/** The views' doors (appkit/views.ista `Doors`): into the showing code, and into a copy. */
interface Doors {
  readonly deliver: StartKey;
  readonly feed: StartKey;
}

export interface Build {
  readonly live: LiveProgram;
  /** The key of every extern of the whole program. */
  readonly externs: readonly string[];
  readonly app: AppSlots;
  readonly doors: Doors;
}

/** What `ista build --interface` writes, as far as a host reads it. */
interface InterfaceFile {
  readonly body: {
    readonly externs: readonly { readonly key: string }[];
    readonly constants?: Readonly<Record<string, { readonly value: unknown }>>;
  };
}

/** The constants the wiring build exports (`--const app --const doors`), by qualified name. */
const wired = { app: '/pkg/app.app', doors: '/lib/appkit/views.doors' };

/** The constant `name` of `wiring`. */
function constantOf(wiring: InterfaceFile, name: string): unknown {
  const constant = wiring.body.constants?.[name];
  if (constant === undefined) {
    throw new Error(`The wiring build exports no constant ${name}.`);
  }
  return constant.value;
}

/**
 * The build of `live`, the whole program, from the interfaces of its two builds as they were
 * written, whether a Node host read them from disk or a page bundled them.
 */
export function buildOf(live: LiveProgram, whole: unknown, wiring: unknown): Build {
  return {
    live,
    externs: (whole as InterfaceFile).body.externs.map(({ key }) => key),
    app: constantOf(wiring as InterfaceFile, wired.app) as AppSlots,
    doors: constantOf(wiring as InterfaceFile, wired.doors) as Doors,
  };
}

/** The start key of the app's action `name`. */
export function actionRun(build: Build, name: string): StartKey {
  const action: ActionSlot | undefined = build.app.actions[name];
  if (action === undefined) {
    throw new Error(`The app has no action ${name}.`);
  }
  return action.run;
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
 * what may reach none of them (a tab, the app's rules) binds them to this.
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
  createRuntime({
    natives: stdNatives,
    store,
    clock: world.clock,
    seed: world.seed,
  }).deploy(world.build.live.compiled);
