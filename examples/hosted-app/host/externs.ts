/**
 * The externs a program binds on a host (contract/mailbox.ista): the host's own three, which only
 * record what to do once the activation calling them commits (§14: an extern is no part of its
 * segment's transaction), the platform's, and every other key of the build refused.
 *
 * - The host finds its externs at the contract's mount, `/lib/contract/`, where every app and library
 *   mounts the contract package: an extern's key names its module by that mount (§13.2).
 * - Refusing panics the calling instance naming the key, so a build reaching an extern its side
 *   doesn't serve (a view reading a table in a browser) fails where it is written.
 */

import type { Runtime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';
import type { Envelope, Link, ViewRecord } from './link/link.ts';

/** What a host binds a program's externs to, by key. */
export type HostExterns = NonNullable<
  NonNullable<Parameters<ReturnType<Runtime['deploy']>['activate']>[1]>['externs']
>;

/** What the runtime tells an extern about its caller, as far as the host reads it. */
interface Caller {
  readonly instance: string;
}

/** What a host extern asked for, applied once its activation committed. */
export type Effect =
  | { readonly kind: 'send'; readonly envelope: Envelope }
  | { readonly kind: 'runAt'; readonly record: ViewRecord }
  | { readonly kind: 'retire'; readonly view: string; readonly by: string };

const MAILBOX = '/lib/contract/mailbox.';

/** The instance that spawned `name`, or none for a context: the runtime names a child `<parent>/<n>`. */
function parentOf(name: string): string | undefined {
  const last = name.lastIndexOf('/');
  return last === -1 ? undefined : name.slice(0, last);
}

/**
 * The externs of the program `tables` describe, but the std's: the host's recording into `record`,
 * then `platform`'s, the rest refused.
 */
export function hostExterns(
  tables: ReturnType<Runtime['deploy']>['tables'],
  platform: HostExterns,
  record: (effect: Effect) => void,
): HostExterns {
  // A Unit extern gives back `null`, its JSON.
  const recording =
    <A extends unknown[]>(effect: (instance: string, ...given: A) => Effect) =>
    (...given: [...A, Caller]) => {
      record(effect((given.at(-1) as Caller).instance, ...(given.slice(0, -1) as A)));
      return null;
    };
  const own = {
    send: recording((from, to: string, body: unknown) => ({
      kind: 'send',
      envelope: { to, from, body },
    })),
    runAt: recording((name, person: string, listing: unknown) => ({
      kind: 'runAt',
      record: { name, parent: parentOf(name) ?? '', person, listing },
    })),
    retire: recording((by, view: string) => ({ kind: 'retire', view, by })),
  };
  const keys = tables.functions.flatMap((entry) =>
    entry.kind === 'extern' && !Object.hasOwn(stdNatives, entry.key) ? [entry.key] : [],
  );
  return Object.fromEntries(
    keys.map((key) => {
      const name = key.startsWith(MAILBOX) ? key.slice(MAILBOX.length, key.indexOf('(')) : '';
      return [key, own[name as keyof typeof own] ?? platform[key] ?? refused(key)];
    }),
  );
}

const refused = (key: string) => () => {
  throw new Error(`${key} isn't bound on this side.`);
};

/** Does what `effect` asked, unless the rules of the externs refuse it. */
export function applyEffect(
  effect: Effect,
  {
    send,
    link,
    failed,
  }: {
    readonly send: (envelope: Envelope) => void;
    readonly link: Link;
    readonly failed: (instance: string, message: string) => void;
  },
): void {
  if (effect.kind === 'send') {
    send(effect.envelope);
  } else if (effect.kind === 'runAt') {
    if (parentOf(effect.record.name) === undefined) {
      failed(effect.record.name, 'Only a spawned instance runs at a person.');
    } else {
      link.moved(effect.record);
    }
  } else if (parentOf(effect.view) === effect.by) {
    link.retired(effect.view);
  } else {
    failed(effect.by, `Only its parent retires ${effect.view}.`);
  }
}
