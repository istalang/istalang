/**
 * The externs a program binds on a host (contract/mailbox.ista): the host's own three, the
 * platform's, and every other key of the build refused.
 *
 * - **Rules are decided at the call, effects leave after the commit.** Whether a call may be made
 *   depends only on its caller and arguments, so a broken one throws there, as a refused extern
 *   does: the activation making it fails, commits nothing and is reported, so the instance stays
 *   where it last committed. What an allowed one does is recorded and done once the activation's
 *   commits are written (§14: an extern is no part of its segment's transaction), so an activation
 *   that fails leaves nothing. Each effect names the instance that asked for it, so the host drops
 *   those of an instance that panicked: a panicking segment never happened (§14).
 * - `runAt` and `retire` are bound only on a host that moves instances (the server's, `Moving`);
 *   elsewhere they are refused like any extern the side doesn't serve.
 * - The host's externs are bound by their exact keys, at the contract's mount `/lib/contract/`,
 *   where every app and library mounts the contract package (§13.2).
 */

import type { Runtime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { Envelope, Moving } from './link/link.ts';

/** A program deployed to a host's runtime. */
export type Deployed = ReturnType<Runtime['deploy']>;

/** What a host binds a program's externs to, by key. */
export type HostExterns = NonNullable<NonNullable<Parameters<Deployed['activate']>[1]>['externs']>;

const SEND = '/lib/contract/mailbox.send(String, /std/json.Json)';
const RUN_AT = '/lib/contract/mailbox.runAt(String, /lib/contract/mailbox.Listing)';
const RETIRE = '/lib/contract/mailbox.retire(String)';

/** What the runtime tells an extern about its caller, as far as the host reads it. */
interface Caller {
  readonly instance: string;
}

/** The instance that spawned `name`, or none for a context: the runtime names a child `<parent>/<n>`. */
function parentOf(name: string): string | undefined {
  const last = name.lastIndexOf('/');
  return last === -1 ? undefined : name.slice(0, last);
}

/** What an extern asked for, done once its activation committed, unless `instance` panicked. */
interface Effect {
  readonly instance: string;
  readonly run: () => void;
}

export interface HostExternsOptions {
  readonly platform: HostExterns;
  readonly send: (envelope: Envelope) => void;
  readonly moving: Moving | undefined;
}

/**
 * The externs of the program `tables` describe, but the std's: the host's, then `platform`'s, the
 * rest refused; `take`, giving what they recorded since it was last emptied, but of the instances
 * that panicked; and `discard`, emptying it.
 */
export function hostExterns(
  tables: Deployed['tables'],
  { platform, send, moving }: HostExternsOptions,
) {
  let outbox: Effect[] = [];
  /** The instances that called `runAt` since the outbox was last emptied. */
  const moved = new Set<string>();
  const own: HostExterns = {
    [SEND]: (to: string, body: unknown, { instance }: Caller) => {
      outbox.push({ instance, run: () => send({ to, from: instance, body }) });
      return null;
    },
    ...(moving && {
      [RUN_AT]: (person: string, listing: unknown, { instance }: Caller) => {
        const parent = parentOf(instance);
        if (parent === undefined) {
          throw new Error('Only a spawned instance runs at a person.');
        }
        if (moved.has(instance) || moving.runsElsewhere(instance)) {
          throw new Error('An instance runs at a person once.');
        }
        moved.add(instance);
        outbox.push({
          instance,
          run: () => moving.moved({ name: instance, parent, person, listing }),
        });
        return null;
      },
      [RETIRE]: (view: string, { instance }: Caller) => {
        if (parentOf(view) !== instance) {
          throw new Error(`Only its parent retires ${view}.`);
        }
        outbox.push({ instance, run: () => moving.retired(view) });
        return null;
      },
    }),
  };
  const discard = () => {
    outbox = [];
    moved.clear();
  };
  const keys = tables.functions.flatMap((entry) =>
    entry.kind === 'extern' && !Object.hasOwn(stdNatives, entry.key) ? [entry.key] : [],
  );
  return {
    externs: Object.fromEntries(
      keys.map((key) => [key, own[key] ?? platform[key] ?? refused(key)]),
    ) as HostExterns,
    take: (panicked: (instance: string) => boolean): readonly (() => void)[] => {
      const taken = outbox.filter(({ instance }) => !panicked(instance));
      discard();
      return taken.map(({ run }) => run);
    },
    discard,
  };
}

const refused = (key: string) => () => {
  throw new Error(`${key} isn't bound on this side.`);
};
