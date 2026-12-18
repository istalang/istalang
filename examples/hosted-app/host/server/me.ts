/**
 * What a person sees around views (`Me`): the app's pages their roles admit, the Inbox views
 * reaching them (To do apart from Following), the chat views of the calls they started, and the
 * reminders raised for the Inbox views reaching them (duties.ts), oldest first. Who is admitted is
 * the app's rule (rules.ts), whom a view reaches too; this only lists. A closed Inbox view is done
 * and leaves the Inbox, its reminders with it; a chat keeps its closed views, as a chat keeps its
 * history.
 */

import type { InboxEntry, Me, PersonId } from '../wire.ts';
import { type Core, isoAt, pageView } from './core.ts';
import { reachesMember } from './rules.ts';

/** Keeps the items `keep` holds of, in order. */
async function kept<T>(items: readonly T[], keep: (item: T) => Promise<boolean>): Promise<T[]> {
  const holds = await Promise.all(items.map(keep));
  return items.filter((_, i) => holds[i]);
}

export async function me(core: Core, person: PersonId): Promise<Me> {
  const { state, people, rules, world } = core;
  const member = people.memberOf(person);
  const pages = await kept(Object.entries(world.build.app.pages), ([, slot]) =>
    rules.admits(slot.who, member),
  );
  const placed = [...state.placed];
  const open = placed.flatMap(([view, each]) =>
    each.place._type === 'Inbox' && !state.closed.has(view)
      ? [{ view, placed: each, place: each.place }]
      : [],
  );
  const inbox = await kept(open, (each) => reachesMember(core, each.placed, member));
  const chat = await kept(
    placed.filter(([, each]) => each.place._type === 'Here'),
    ([, each]) => reachesMember(core, each, member),
  );
  return {
    person: member.person,
    pages: pages.map(([name, slot]) => ({ name, title: slot.title, view: pageView(name, person) })),
    inbox: inbox.map(
      ({ view, placed: { title }, place: { following, due } }): InboxEntry => ({
        view,
        title,
        following,
        ...(due === null ? {} : { due }),
      }),
    ),
    chat: chat.map(([view, { title }]) => ({ view, title })),
    notices: inbox
      .flatMap(({ view, placed: { title, reminders } }) =>
        reminders.map((at) => ({ view, title, at })),
      )
      .toSorted((a, b) => Number(a.at > b.at) - Number(a.at < b.at))
      .map(({ view, title, at }) => ({ view, title, at: isoAt(at), kind: 'reminder' })),
  };
}
