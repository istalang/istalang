/**
 * Who sees what and when duties fall due, and the server's live starts of the app's code.
 *
 * - The app library's rules (appkit/app.ista `Rules`), which the server starts by their keys in the
 *   app's wiring: whether a slot's `Who` admits a person, the audience a view placed for an Inbox
 *   settles to, whether that reaches a person, when a schedule next occurs in the installation's
 *   zone, and when a waiting view's next reminder falls. No TypeScript decides any of them; this
 *   only crosses: a person by the roles the directory binds them to, a time as the ISO 8601 a `Time`
 *   reads and writes, results as the rules give them. Each is a pure ista function, so a start runs
 *   it live, every extern refusing.
 * - A chat view reaches whoever started the context that placed it. That is the host's record of
 *   who started a call (door.ts `call`), not a rule of the app's: the app places a view `Here`, in
 *   the chat of whatever runs it, and only the host knows whose chat that is.
 */

import type { Json } from '../wire.ts';
import { type HostExterns, refusingExterns, type Who, type World } from '../world.ts';
import { type Core, isoAt, type Placed } from './core.ts';
import { type Installation, type Member, personRolesOf, roleOf } from './installation.ts';

export interface Rules {
  readonly admits: (who: Who, member: Member) => Promise<boolean>;
  /** The audience `to` of a view placed now, settled: `turn` counts earlier placements for it. */
  readonly settle: (to: Json, turn: number) => Promise<Json>;
  readonly reaches: (settled: Json, member: Member) => Promise<boolean>;
  /** The first occurrence of a schedule's `when` after `after`; none for one that never falls. */
  readonly occursAfter: (when: Json, after: bigint) => Promise<bigint | undefined>;
  /** When the reminder of a view placed at `placed` falls after `sent` earlier ones, if one does. */
  readonly remindAt: (remind: Json, placed: bigint, sent: number) => Promise<bigint | undefined>;
}

/** A `Time?` a rule gave, in milliseconds since the epoch. */
const timeOf = (value: unknown): bigint | undefined =>
  value === null ? undefined : BigInt(Date.parse(value as string));

/**
 * What the function `key` of `world`'s build gives `args`, started live on the world's clock and
 * seed with `externs`, as JSON. A start that doesn't finish is a broken app, thrown.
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

/** The rules of `world`'s app over `installation`: its members, whose order turns follow, its zone. */
export function rulesOf(world: World, { people, zone }: Installation): Rules {
  const { members } = people;
  const { app } = world.build;
  const externs = refusingExterns(world.build, 'A rule');
  const run = (key: string, args: readonly unknown[]) => startLive(world, key, args, externs);
  return {
    admits: async (who, member) =>
      (await run(app.rules.admits, [who, member.roles.map(roleOf)])) === true,
    settle: async (to, turn) =>
      (await run(app.rules.settle, [to, members.map(personRolesOf), turn])) as Json,
    reaches: async (settled, member) =>
      (await run(app.rules.reaches, [settled, personRolesOf(member)])) === true,
    occursAfter: async (when, after) =>
      timeOf(await run(app.rules.occursAfter, [when, zone, isoAt(after)])),
    remindAt: async (remind, placed, sent) =>
      timeOf(await run(app.rules.remindAt, [remind, isoAt(placed), sent])),
  };
}

/** Whether a placed view reaches `member`: theirs to open, and listed in their `me`. */
export async function reachesMember(core: Core, placed: Placed, member: Member): Promise<boolean> {
  if (placed.place._type === 'Here') {
    return core.state.starters.get(placed.ctx) === member.person.id;
  }
  return placed.settled !== undefined && (await core.rules.reaches(placed.settled, member));
}
