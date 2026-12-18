/**
 * The app library's rules for the host (appkit/app.ista `Rules`), which the server starts by their
 * keys in the app's wiring: whether a slot's `Who` admits a person, the audience a view placed for
 * an Inbox settles to, and whether that reaches a person. No TypeScript decides any of them; this
 * only crosses: a person by the roles the directory binds them to, results as the rules give them.
 *
 * Each is a pure ista function, so a start runs it live on the server's clock and seed, every extern
 * refusing; one that doesn't finish is a broken app, thrown.
 */

import type { Json } from '../wire.ts';
import { refusingExterns, type Who, type World } from '../world.ts';
import { type Member, personRolesOf, roleOf } from './people.ts';

export interface Rules {
  readonly admits: (who: Who, member: Member) => Promise<boolean>;
  /** The audience `to` of a view placed now, settled: `turn` counts earlier placements for it. */
  readonly settle: (to: Json, turn: number) => Promise<Json>;
  readonly reaches: (settled: Json, member: Member) => Promise<boolean>;
}

/** The rules of `world`'s app, over the installation's `members` (whose order turns follow). */
export function rulesOf(world: World, members: readonly Member[]): Rules {
  const { live, app } = world.build;
  const run = async (key: string, args: readonly unknown[]): Promise<unknown> => {
    const ended = await live.start({
      function: key,
      arguments: args,
      externs: refusingExterns(world.build, 'A rule'),
      clock: world.clock,
      seed: world.seed,
    });
    if (ended.kind !== 'finished') {
      throw new Error(`The rule ${key} ended ${ended.kind}.`);
    }
    return JSON.parse(ended.text);
  };
  return {
    admits: async (who, member) =>
      (await run(app.rules.admits, [who, member.roles.map(roleOf)])) === true,
    settle: async (to, turn) =>
      (await run(app.rules.settle, [to, members.map(personRolesOf), turn])) as Json,
    reaches: async (settled, member) =>
      (await run(app.rules.reaches, [settled, personRolesOf(member)])) === true,
  };
}
