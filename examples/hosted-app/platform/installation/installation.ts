/**
 * A mock installation of the leave app, as a platform holds one: its people and their roles, its
 * time zone, its settings, and the externs the app's ista code calls on the platform, by key
 * (contract/people.ista, schedules.ista's `zone`, tables.ista through tables.ts).
 *
 * - **Who a request is** is a header naming a person (`x-person`): the mock's session, the one place
 *   that decides who a browser is.
 * - A person's roles are the app's role names (leave/roles.ista); a role crosses as its variant,
 *   compared by its `_type`.
 */

import type { Clock } from 'istalang/clock';
import type { HostExterns } from '../../host/executor/externs.ts';
import { tableStore } from './tables.ts';

export interface Member {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly string[];
}

export const members: readonly Member[] = [
  { id: 'sara', name: 'Sara', roles: ['Employees'] },
  { id: 'ali', name: 'Ali', roles: ['Approvers'] },
  { id: 'hana', name: 'Hana', roles: ['Hr'] },
];

/** The request header naming the session's person. */
export const SESSION = 'x-person';

/** The person whose session `request` belongs to, or none. */
export function personOf(request: Request): string | undefined {
  const id = request.headers.get(SESSION);
  return members.some((member) => member.id === id) ? (id ?? undefined) : undefined;
}

function memberOf(id: string): Member {
  const member = members.find((each) => each.id === id);
  if (member === undefined) {
    throw new Error(`No person ${id} works here.`);
  }
  return member;
}

/** The person an entry runs for (contract/people.ista `Viewer`). */
export const viewerOf = (id: string) => ({
  person: { id, name: memberOf(id).name },
  lang: 'en',
});

interface Role {
  readonly _type: string;
}

const holding = (role: Role) => members.filter((member) => member.roles.includes(role._type));

/** The installation's externs, its notices and its table rows, on `clock`. */
export function installationOf(clock: Clock) {
  const notices = new Map<string, string[]>();
  const tables = tableStore(clock);
  const externs: HostExterns = {
    '/lib/contract/people.holds(String, R)': (person: string, role: Role) =>
      holding(role).some((member) => member.id === person),
    '/lib/contract/people.membersOf(R)': (role: Role) =>
      holding(role).map((member) => viewerOf(member.id)),
    '/lib/contract/people.viewerOf(String)': viewerOf,
    '/lib/contract/people.notify(String, String)': (person: string, text: string) => {
      notices.set(person, [...(notices.get(person) ?? []), text]);
      return null;
    },
    // The yearly reset falls on Nowruz, as Tehran's wall clock reads it.
    '/lib/contract/schedules.zone': () => 'Asia/Tehran',
    '/pkg/settings.settings': () => ({ yearlyDays: 26n, remindAfter: 'P2D' }),
    '/pkg/balances/balances.balances': () => ({ key: 'balances' }),
    ...tables.externs,
  };
  return { externs, noticesOf: (person: string) => notices.get(person) ?? [], rows: tables.rows };
}
