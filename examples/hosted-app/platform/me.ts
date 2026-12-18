/**
 * What a person sees around views in the mock platform (`Me`): the app's pages their roles admit,
 * the Inbox views reaching them (To do apart from Following), the chat views of the calls they
 * started, and the reminders raised for the Inbox views reaching them (duties.ts), oldest first.
 * Who is admitted and whom a view reaches are the app's rules; this only lists. A closed Inbox view
 * is done and leaves the Inbox, its reminders with it; a chat keeps its closed views, as a chat keeps
 * its history.
 */

import { isoAt } from '../bridge/json.ts';
import type { Person, PersonId, ViewKey } from '../bridge/wire.ts';
import type { Rules } from './app/rules.ts';
import { type AppSlots, pageView } from './app/slots.ts';
import type { Inbox, Place, Shown } from './inbox.ts';
import type { Directory } from './installation.ts';

/** A view listed by its title. */
interface Listed {
  readonly view: ViewKey;
  readonly title: string;
}

export interface Me {
  readonly person: Person;
  readonly pages: readonly (Listed & { readonly name: string })[];
  /** To act on (To do), or to follow (Following). */
  readonly inbox: readonly (Listed & { readonly following: boolean })[];
  readonly chat: readonly Listed[];
  readonly notices: readonly (Listed & { readonly at: string; readonly kind: 'reminder' })[];
}

/** Keeps the items `keep` holds of, in order. */
async function kept<T>(items: readonly T[], keep: (item: T) => Promise<boolean>): Promise<T[]> {
  const holds = await Promise.all(items.map(keep));
  return items.filter((_, i) => holds[i]);
}

/** Whether `view` was placed for an Inbox. */
const isInInbox = (
  view: Shown,
): view is Shown & { readonly place: Extract<Place, { readonly _type: 'Inbox' }> } =>
  view.place._type === 'Inbox';

interface Sources {
  readonly app: AppSlots;
  readonly people: Directory;
  readonly rules: Rules;
  readonly inbox: Inbox;
}

export async function me({ app, people, rules, inbox }: Sources, person: PersonId): Promise<Me> {
  const member = people.memberOf(person);
  const pages = await kept(Object.entries(app.pages), ([, slot]) => rules.admits(slot.who, member));
  const shown = [...inbox.shown.values()];
  const reaching = await kept(shown, (view) => inbox.reaches(view, member));
  const waiting = reaching.filter(isInInbox).filter(({ placed }) => !placed.closed);
  return {
    person: member.person,
    pages: pages.map(([name, slot]) => ({ name, title: slot.title, view: pageView(name, person) })),
    inbox: waiting.map(({ view, placed, place }) => ({
      view,
      title: placed.title,
      following: place.following,
    })),
    chat: reaching
      .filter(({ place }) => place._type === 'Here')
      .map(({ view, placed }) => ({ view, title: placed.title })),
    notices: waiting
      .flatMap(({ view, placed, reminders }) =>
        reminders.map((at) => ({ view, title: placed.title, at })),
      )
      .toSorted((a, b) => Number(a.at > b.at) - Number(a.at < b.at))
      .map(({ view, title, at }) => ({ view, title, at: isoAt(at), kind: 'reminder' as const })),
  };
}
