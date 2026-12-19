/**
 * A mock installation of the app, as a platform holds one: its people and the roles it binds them
 * to, its time zone (where its schedules' wall clock is), and the data the app's externs read of it
 * (its settings, its tables' handles), each by its extern's qualified name.
 *
 * A `PersonId` resolves in its directory and nowhere else; the page's person picker and the
 * scenario read the same directory. A person it doesn't hold is the bridge's `UnknownPerson`.
 */

import type { Json, Person, PersonId, Viewer } from '../bridge/contract.ts';
import { UnknownPerson } from '../bridge/seam.ts';

export interface Member {
  readonly person: Person;
  readonly lang: string;
  /** The app's roles, by name (leave/models/Role.ista). */
  readonly roles: readonly string[];
}

export interface Directory {
  /** Every member, in the directory's order, which turns follow. */
  readonly members: readonly Member[];
  /** The member `person` is; `UnknownPerson` if none is. */
  readonly memberOf: (person: PersonId) => Member;
}

export function directoryOf(members: readonly Member[]): Directory {
  const byId = new Map(members.map((member) => [member.person.id, member]));
  return {
    members,
    memberOf: (person) => {
      const member = byId.get(person);
      if (member === undefined) {
        throw new UnknownPerson(person);
      }
      return member;
    },
  };
}

/** The person an entry runs for. */
export const viewerOf = ({ person, lang }: Member): Viewer => ({ person, lang });

export interface Installation {
  readonly people: Directory;
  /** An IANA time zone, which a schedule's `When` reads its wall clock in. */
  readonly zone: string;
  /** What each extern of the installation's data gives, by its qualified name. */
  readonly data: Readonly<Record<string, () => Json>>;
}

/** The leave app's installation: who works there, and its leave settings and balances table. */
export const leaveInstallation: Installation = {
  people: directoryOf([
    { person: { id: 'person-sara-7f3', name: 'Sara' }, lang: 'en', roles: ['Employees'] },
    { person: { id: 'a1', name: 'Ali' }, lang: 'en', roles: ['Approvers'] },
    { person: { id: 'h1', name: 'Hana' }, lang: 'en', roles: ['Hr'] },
  ]),
  // Its yearly reset falls on Nowruz, as Tehran's wall clock reads it.
  zone: 'Asia/Tehran',
  data: {
    // leave/data/settings.ista
    '/pkg/data/settings.settings': () => ({ yearlyDays: 26n, remindAfter: 'P2D' }),
    // leave/data/balances.ista: the handle of its table in the store.
    '/pkg/data/balances.balances': () => ({ key: 'balances' }),
  },
};
