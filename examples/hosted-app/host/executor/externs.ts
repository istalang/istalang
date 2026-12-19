/**
 * The externs an executor binds (contract/mailbox.ista): the host's three, the platform's, and every
 * other extern of the build refused.
 *
 * - **Rules are checked at the call, effects run after the commit.** Whether a call is allowed
 *   depends only on its caller and arguments, so a broken one throws there, as a refused extern
 *   does: its activation fails, commits nothing and is reported. What an allowed call does waits in
 *   the outbox until the activation committed (§14: an extern is no part of its segment's
 *   transaction); the effects of an instance that panicked are dropped, its panicking segment never
 *   having happened (the host can't tell it from that activation's earlier segments).
 * - `runAt` is bound only where views are moved from (the server's `MovedViews`); `retire`, a parent
 *   ending an instance it spawned, on both sides: the server takes a moved view off its person's
 *   list, a browser drops a view's modal (`BindOptions.retire`).
 * - The host's externs are bound by exact key, at the contract's mount `/lib/contract/`, where every
 *   app and library mounts the contract package (§13.2).
 */

import type { Runtime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { Message, MovedViews } from './messages.ts';
import { parentOf } from './names.ts';

/** A program deployed to a runtime. */
export type Deployed = ReturnType<Runtime['deploy']>;

/** Externs by key, as a runtime binds them. */
export type HostExterns = NonNullable<NonNullable<Parameters<Deployed['activate']>[1]>['externs']>;

const SEND = '/lib/contract/mailbox.send(String, /std/json.Json)';
const RUN_AT = '/lib/contract/mailbox.runAt(String, /lib/contract/mailbox.Listing)';
const RETIRE = '/lib/contract/mailbox.retire(String)';

/** What the runtime tells an extern about its caller, as far as the host reads it. */
interface Caller {
  readonly instance: string;
}

interface Effect {
  readonly instance: string;
  readonly run: () => void;
}

export interface BindOptions {
  readonly platform: HostExterns;
  readonly send: (message: Message) => void;
  readonly movedViews: MovedViews | undefined;
  /** Ends the instance `view`, its caller's child, once the caller's activation committed. */
  readonly retire: (view: string) => void;
  /** The app whose build the externs are bound for. */
  readonly app: string;
}

/** The externs of the program `tables` describe (the std's aside), and the outbox their effects wait in. */
export function bindExterns(
  tables: Deployed['tables'],
  { platform, send, movedViews, retire, app }: BindOptions,
) {
  let outbox: Effect[] = [];
  const movedNow = new Set<string>();
  const later = (instance: string, run: () => void) => {
    outbox.push({ instance, run });
    return null;
  };
  const own: HostExterns = {
    [SEND]: (to: string, body: unknown, { instance }: Caller) =>
      later(instance, () => send({ to, from: instance, body })),
    [RETIRE]: (view: string, { instance }: Caller) => {
      if (parentOf(view) !== instance) {
        throw new Error(`Only its parent retires ${view}.`);
      }
      return later(instance, () => retire(view));
    },
    ...(movedViews && {
      [RUN_AT]: (person: string, listing: unknown, { instance }: Caller) => {
        const parent = parentOf(instance);
        if (parent === undefined) {
          throw new Error('Only a spawned instance runs at a person.');
        }
        if (movedNow.has(instance) || movedViews.has(instance)) {
          throw new Error('An instance runs at a person once.');
        }
        movedNow.add(instance);
        return later(instance, () =>
          movedViews.add({ name: instance, app, parent, person, listing }),
        );
      },
    }),
  };
  const clearOutbox = () => {
    outbox = [];
    movedNow.clear();
  };
  const keys = tables.functions.flatMap((entry) =>
    entry.kind === 'extern' && !Object.hasOwn(stdNatives, entry.key) ? [entry.key] : [],
  );
  return {
    externs: Object.fromEntries(
      keys.map((key) => [key, own[key] ?? platform[key] ?? refused(key)]),
    ) as HostExterns,
    /** The effects waiting, but those of instances that panicked; empties the outbox. */
    takeOutbox: (panicked: (instance: string) => boolean): readonly (() => void)[] => {
      const kept = outbox.filter(({ instance }) => !panicked(instance)).map(({ run }) => run);
      clearOutbox();
      return kept;
    },
    clearOutbox,
  };
}

const refused = (key: string) => () => {
  throw new Error(`${key} isn't bound on this side.`);
};
