/**
 * The installation's people: each a `Person` and the app's roles it binds them to. The server
 * resolves a `PersonId` here and nowhere else; the page's person picker and the scenario read the
 * same directory. A person the directory doesn't hold is `UnknownPerson`, an error, never a reply.
 */

import type { Json, Person, PersonId } from '../wire.ts';

/** The person an entry runs for (appkit/people.ista `Viewer`). */
interface Viewer {
  readonly person: Person;
  readonly lang: string;
}

export interface Member {
  readonly person: Person;
  readonly lang: string;
  /** The app's roles, by name (leave/models/Role.ista). */
  readonly roles: readonly string[];
}

export class UnknownPerson extends Error {
  readonly person: PersonId;

  constructor(person: PersonId) {
    super(`No person ${person} is in the directory.`);
    this.name = 'UnknownPerson';
    this.person = person;
  }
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

/** A role by name, as the app's role enum encodes it. */
export const roleOf = (name: string): Json => ({ _type: name });

/** `member` as the app's rules read a person (appkit/people.ista `PersonRoles`). */
export const personRolesOf = ({ person, roles }: Member): Json => ({
  id: person.id,
  roles: roles.map(roleOf),
});

/** The leave app's installation: who works there and the roles the app gives them. */
export const leavePeople = directoryOf([
  { person: { id: 'person-sara-7f3', name: 'Sara' }, lang: 'en', roles: ['Employees'] },
  { person: { id: 'a1', name: 'Ali' }, lang: 'en', roles: ['Approvers'] },
  { person: { id: 'h1', name: 'Hana' }, lang: 'en', roles: ['Hr'] },
]);
