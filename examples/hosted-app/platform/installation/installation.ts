/**
 * A mock installation of its apps (leave, the kitchen showing the uikit, the showcase using it in
 * product screens, and the views test app), as a platform holds one: its people and their roles, its
 * time zone, its settings, and the externs the app's ista code calls on the platform, by key
 * (contract/people.ista, schedules.ista's `zone`, tables.ista through tables.ts).
 *
 * - **Who a request is** is a header naming a person (`x-person`): the mock's session, the one place
 *   that decides who a browser is.
 * - A person holds roles of each app, by the app's role names (leave/roles.ista); a role crosses as
 *   its variant, compared by its `_type`, in the app whose code asks.
 */

import type { Clock } from 'istalang/clock';
import type { HostExterns } from '../../host/executor/externs.ts';
import { type Role, registryOf } from '../slots/registry.ts';
import { tableStore } from './tables.ts';

/** The apps this installation runs, each named as its package's folder under `ista/` is. */
export const INSTALLED: readonly string[] = ['leave', 'kitchen', 'showcase', 'views-test-app'];

export interface Member {
  readonly id: string;
  readonly name: string;
  /** Each app's roles the person holds, by app. */
  readonly roles: Readonly<Record<string, readonly string[]>>;
}

export const members: readonly Member[] = [
  { id: 'sara', name: 'Sara', roles: { leave: ['Employees'] } },
  { id: 'ali', name: 'Ali', roles: { leave: ['Approvers'] } },
  { id: 'hana', name: 'Hana', roles: { leave: ['Hr'] } },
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

/** Whether `person` holds `app`'s role named `role`. */
export const holds = (person: string, app: string, role: string) =>
  members.some((member) => member.id === person && member.roles[app]?.includes(role));

/** The data each app's externs read at this installation, by key. */
const appData: Readonly<Record<string, HostExterns>> = {
  leave: {
    // The app's own defaults (leave/settings.ista).
    '/pkg/settings.settings': () => ({}),
    '/pkg/balances/balances.balances': () => ({ key: 'balances' }),
  },
  showcase: {
    '/pkg/purchase/request.requests': () => ({ key: 'requests' }),
  },
};

/** The installation's externs of each app, its notices, its table rows and its apps' registrations. */
export function installationOf(clock: Clock) {
  const notices = new Map<string, string[]>();
  const tables = tableStore(clock);
  const registry = registryOf();
  const externsOf = (app: string): HostExterns => ({
    '/lib/contract/people.holds(String, R)': (person: string, role: Role) =>
      holds(person, app, role._type),
    '/lib/contract/people.membersOf(R)': (role: Role) =>
      members.filter(({ id }) => holds(id, app, role._type)).map(({ id }) => viewerOf(id)),
    '/lib/contract/people.viewerOf(String)': viewerOf,
    '/lib/contract/people.notify(String, String)': (person: string, text: string) => {
      notices.set(person, [...(notices.get(person) ?? []), text]);
      return null;
    },
    // The yearly reset falls on Nowruz, as Tehran's wall clock reads it.
    '/lib/contract/app.zone': () => 'Asia/Tehran',
    ...tables.externs,
    ...registry.externsOf(app),
    ...appData[app],
  });
  return {
    externsOf,
    registry,
    noticesOf: (person: string) => notices.get(person) ?? [],
    rows: tables.rows,
  };
}
