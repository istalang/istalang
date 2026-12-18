/**
 * The app library's rules (contract/app.ista `Rules`), which the platform starts by their keys in the
 * app's slots: whether a slot's `Who` admits a person, the audience a view placed for an Inbox
 * settles to, whether that reaches a person, when a schedule next occurs in the installation's zone,
 * and when a waiting view's next reminder falls. No TypeScript decides any of them; this only
 * crosses: a person by the roles the directory binds them to, a time as the ISO 8601 a `Time` reads
 * and writes, results as the rules give them. Each is a pure ista function, so a start runs it live,
 * every extern refusing.
 */

import { isoAt } from '../../bridge/json.ts';
import { refusingExterns, type World } from '../../bridge/program/world.ts';
import type { Json } from '../../bridge/wire.ts';
import type { Installation, Member } from '../installation.ts';
import { appOf, startLive, type Who } from './slots.ts';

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

/** A role by name, as the app's role enum encodes it. */
const roleOf = (name: string): Json => ({ _type: name });

/** `member` as the app's rules read a person (contract/people.ista `PersonRoles`). */
const personRolesOf = ({ person, roles }: Member): Json => ({
  id: person.id,
  roles: roles.map(roleOf),
});

/** A `Time?` a rule gave, in milliseconds since the epoch. */
const timeOf = (value: unknown): bigint | undefined =>
  value === null ? undefined : BigInt(Date.parse(value as string));

/** The rules of `world`'s app over `installation`: its members, whose order turns follow, its zone. */
export function rulesOf(world: World, { people, zone }: Installation): Rules {
  const { members } = people;
  const { rules } = appOf(world.build);
  const externs = refusingExterns(world.build, 'A rule');
  const run = (key: string, args: readonly unknown[]) => startLive(world, key, args, externs);
  return {
    admits: async (who, member) =>
      (await run(rules.admits, [who, member.roles.map(roleOf)])) === true,
    settle: async (to, turn) =>
      (await run(rules.settle, [to, members.map(personRolesOf), turn])) as Json,
    reaches: async (settled, member) =>
      (await run(rules.reaches, [settled, personRolesOf(member)])) === true,
    occursAfter: async (when, after) =>
      timeOf(await run(rules.occursAfter, [when, zone, isoAt(after)])),
    remindAt: async (remind, placed, sent) =>
      timeOf(await run(rules.remindAt, [remind, isoAt(placed), sent])),
  };
}
