/**
 * The app's slots as the platform reads them (contract/app.ista `App`): the `app` constant of the
 * build's wiring, its functions by start key, and how the platform starts one live (a page's
 * `load`, a rule). Pages, actions, schedules and the rules are the platform's extension points; the
 * bridge reads none of them.
 *
 * A page has no code showing it, so it opens in a context of its own per person, keyed
 * `page:<page>:<person>` (appkit/pages.ista).
 */

import {
  type Build,
  constantOf,
  type HostExterns,
  type World,
} from '../../bridge/program/world.ts';
import type { Json, PersonId, ViewKey } from '../../bridge/wire.ts';

/** A start key: a top-level function a host starts or activates by it. */
type StartKey = string;

/** Who may use a slot (contract/app.ista `Who<R>`), its roles as the app's role enum encodes. */
export type Who =
  | { readonly _type: 'Everyone' }
  | { readonly _type: 'Roles'; readonly roles: Json };

interface PageSlot {
  readonly title: string;
  readonly who: Who;
  /** Live: loads the page's props for a viewer. */
  readonly load: StartKey;
  /** Begins the person's copy in the page's context, unless it has. */
  readonly open: StartKey;
}

interface ActionSlot {
  readonly run: StartKey;
}

interface ScheduleSlot {
  /** When it runs (contract/app.ista `When`), which the rules read. */
  readonly when: Json;
  /** Runs one occurrence, given its time. */
  readonly run: StartKey;
}

/** The rules over the app's roles and its duties' times (contract/app.ista `Rules`). */
interface RuleKeys {
  readonly admits: StartKey;
  readonly settle: StartKey;
  readonly reaches: StartKey;
  readonly occursAfter: StartKey;
  readonly remindAt: StartKey;
}

export interface AppSlots {
  readonly pages: Readonly<Record<string, PageSlot>>;
  readonly actions: Readonly<Record<string, ActionSlot>>;
  readonly schedules: Readonly<Record<string, ScheduleSlot>>;
  readonly rules: RuleKeys;
}

export const appOf = (build: Build): AppSlots => constantOf(build, '/pkg/app.app') as AppSlots;

/** The start key of the app's action `name`. */
export function actionRun(build: Build, name: string): StartKey {
  const action = appOf(build).actions[name];
  if (action === undefined) {
    throw new Error(`The app has no action ${name}.`);
  }
  return action.run;
}

/** The key of a page's view for one person. */
export const pageView = (page: string, person: PersonId): ViewKey => `page:${page}:${person}`;

/** The page `view` is the key of for `person`, if it is one. */
export function pageOf(view: ViewKey, person: PersonId): string | undefined {
  const [kind, page, whose] = view.split(':');
  return kind === 'page' && whose === person ? page : undefined;
}

/**
 * What the function `key` gives `args`, started live on `world`'s clock and seed with `externs`, as
 * JSON. A start that doesn't finish is a broken app, thrown.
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
  return JSON.parse(ended.text);
}
