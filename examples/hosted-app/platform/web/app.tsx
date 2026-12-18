/**
 * The mock platform's page: pick a person, then use the app as them. What they see around views is
 * their `me` (me.ts): the pages their roles admit, their Inbox (To do apart from Following),
 * the chat views their calls placed, and their notices; picking one opens it in their tab.
 *
 * - **One tab per person**, as each person has their own browser: switching person opens a new tab,
 *   which restores their views' instances from the server, never from another person's.
 * - **`me` is read again** after each change to the open view, and every few seconds, since what
 *   someone else does (Sara sending a request into Ali's Inbox, a reminder coming due) reaches no
 *   open view of this person's: the wire pushes only to views. A queued post that failed is shown
 *   as `me`'s failure is.
 * - Who may be picked is the installation's directory, which the page is given whole; it is also
 *   the profiles a person in a drawing is named by (components/profiles.ts).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Person, PersonId, ViewKey } from '../../bridge/contract.ts';
import { createTab } from '../../bridge/mirror/index.ts';
import type { World } from '../../bridge/program/world.ts';
import type { Transport } from '../../bridge/wire.ts';
import { Profiles } from '../components/profiles.ts';
import type { Me } from '../me.ts';
import { failure } from './failure.ts';
import { ViewPane } from './view-pane.tsx';

const texts = {
  title: 'Leave · hosted app',
  person: 'Person',
  loading: 'Loading…',
  nothing: 'Nothing to show yet.',
  pages: 'Pages',
  toDo: 'To do',
  following: 'Following',
  chat: 'Chat',
  notices: 'Notices',
  reminder: (at: string) => `reminder, ${at}`,
};

/** How often `me` is read again while nothing else asked for it. */
const ME_REFRESH_MS = 5000;

/** A view the person picked, with the title it was listed under. */
interface Picked {
  readonly view: ViewKey;
  readonly title: string;
}

export interface AppProps {
  readonly world: World;
  readonly transport: Transport;
  readonly me: (person: PersonId) => Promise<Me>;
  readonly people: readonly Person[];
}

/** The person's `me`, read again whenever `refresh` is called and every `ME_REFRESH_MS`. */
function useMe(read: AppProps['me'], person: PersonId) {
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [failed, setFailed] = useState<string | undefined>(undefined);
  const refresh = useCallback(() => {
    read(person).then(
      (got) => {
        setMe(got);
        setFailed(undefined);
      },
      (error: unknown) => setFailed(failure(error)),
    );
  }, [read, person]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, ME_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);
  // A read for the person picked before may land after the switch: it is no one's to show.
  return { me: me?.person.id === person ? me : undefined, failed, refresh };
}

/** A titled list of views to pick from; nothing when it is empty. */
function ViewList({
  heading,
  views,
  picked,
  pick,
}: {
  readonly heading: string;
  readonly views: readonly (Picked & { readonly detail?: string })[];
  readonly picked: Picked | undefined;
  readonly pick: (view: Picked) => void;
}) {
  if (views.length === 0) {
    return null;
  }
  return (
    <nav aria-label={heading} className="flex flex-col gap-1">
      <h2 className="font-semibold text-slate-500 text-xs uppercase">{heading}</h2>
      {views.map(({ view, title, detail }) => (
        <button
          aria-current={picked?.view === view ? 'page' : undefined}
          className="rounded-md px-2 py-1 text-left text-sm hover:bg-slate-200 aria-[current=page]:bg-slate-800 aria-[current=page]:text-white"
          key={view}
          onClick={() => pick({ view, title })}
          type="button"
        >
          {title}
          {detail === undefined ? null : <span className="block text-xs opacity-70">{detail}</span>}
        </button>
      ))}
    </nav>
  );
}

/** Everything `me` lists to pick from, in the nav. */
function Nav({
  me,
  picked,
  pick,
}: {
  readonly me: Me;
  readonly picked: Picked | undefined;
  readonly pick: (view: Picked) => void;
}) {
  const entries = (following: boolean) => me.inbox.filter((entry) => entry.following === following);
  return (
    <aside className="flex w-60 shrink-0 flex-col gap-5">
      <ViewList heading={texts.pages} pick={pick} picked={picked} views={me.pages} />
      <ViewList heading={texts.toDo} pick={pick} picked={picked} views={entries(false)} />
      <ViewList heading={texts.following} pick={pick} picked={picked} views={entries(true)} />
      <ViewList heading={texts.chat} pick={pick} picked={picked} views={me.chat} />
      <ViewList
        heading={texts.notices}
        pick={pick}
        picked={picked}
        views={me.notices.map(({ view, title, at }) => ({
          view,
          title,
          detail: texts.reminder(at),
        }))}
      />
    </aside>
  );
}

export function App({ world, transport, me: readMe, people }: AppProps) {
  const [person, setPerson] = useState<PersonId>(people[0]?.id ?? '');
  const [picked, setPicked] = useState<Picked | undefined>(undefined);
  const [lost, setLost] = useState<string | undefined>(undefined);
  const tab = useMemo(
    () => createTab(world, transport, person, (error) => setLost(failure(error))),
    [world, transport, person],
  );
  const { me, failed: unread, refresh } = useMe(readMe, person);
  const failed = unread ?? lost;
  const shown = picked ?? me?.pages[0];
  const names = useMemo(() => new Map(people.map(({ id, name }) => [id, name])), [people]);
  const nameOf = useCallback((id: PersonId) => names.get(id) ?? id, [names]);
  return (
    <Profiles.Provider value={nameOf}>
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <header className="flex items-center justify-between border-slate-200 border-b bg-white px-6 py-3">
          <h1 className="font-semibold">{texts.title}</h1>
          <label className="flex items-center gap-2 text-sm">
            {texts.person}
            <select
              className="rounded-md border border-slate-300 px-2 py-1"
              onChange={(event) => {
                setPerson(event.target.value);
                setPicked(undefined);
              }}
              value={person}
            >
              {people.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </header>
        {failed === undefined ? null : (
          <p className="px-6 pt-4 text-rose-700 text-sm" role="alert">
            {failed}
          </p>
        )}
        {me === undefined ? (
          <p className="p-6 text-slate-500">{texts.loading}</p>
        ) : (
          <div className="flex gap-8 p-6">
            <Nav me={me} pick={setPicked} picked={shown} />
            <main className="min-w-0 flex-1">
              {shown === undefined ? (
                <p className="text-slate-500">{texts.nothing}</p>
              ) : (
                <ViewPane
                  key={`${person} ${shown.view}`}
                  onChanged={refresh}
                  tab={tab}
                  title={shown.title}
                  view={shown.view}
                />
              )}
            </main>
          </div>
        )}
      </div>
    </Profiles.Provider>
  );
}
