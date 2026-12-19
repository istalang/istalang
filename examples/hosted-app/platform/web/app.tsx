/**
 * The mock platform's page: a person picked, their browser connected to the backend (host/browser),
 * the app's pages and services they are admitted to, and every view moved to them, each in a pane
 * drawing what the view last sent the screen.
 *
 * - **Where a view shows** is its listing's: a page's pane holds the views its context placed `Here`,
 *   the chat those of the services the person started, To do and Following their own.
 * - A pane sends its view `Opened` when it mounts and whenever the browser lists views again, as on
 *   reconnecting, so the view's process gives it fresh props.
 */

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import type { MovedView } from '../../host/executor/messages.ts';
import { Profiles } from '../components/profiles.ts';
import { DrawingView } from '../components/views.tsx';
import type { Member } from '../installation/installation.ts';
import type { connectPerson } from './connect.ts';
import type { Screen } from './screen.ts';

type Person = ReturnType<typeof connectPerson>;

interface Listed {
  readonly key: string;
  readonly title: string;
}

interface Me {
  readonly pages: readonly Listed[];
  readonly services: readonly Listed[];
  readonly notices: readonly string[];
}

interface Listing {
  readonly title: string;
  readonly place: { readonly _type: 'Here' | 'Todo' | 'Following' };
}

const listingOf = (view: MovedView) => view.listing as Listing;

function ViewPane({ screen, view }: { readonly screen: Screen; readonly view: MovedView }) {
  useEffect(() => screen.open(view.name), [screen, view]);
  const output = useSyncExternalStore(screen.subscribe, () => screen.output(view.name));
  return (
    <article className="flex flex-col gap-1">
      <h3 className="text-slate-500 text-xs uppercase">{listingOf(view).title}</h3>
      <DrawingView
        actions={{
          edit: (node, value) => screen.edit(view.name, node, value),
          press: (node) => screen.press(view.name, node),
        }}
        drawing={output?.drawing ?? {}}
      />
      {output?.refused ? <p className="text-rose-600 text-sm">{output.refused}</p> : null}
    </article>
  );
}

function Panes(props: { readonly person: Person; readonly views: readonly MovedView[] }) {
  return props.views.map((view) => (
    <ViewPane key={view.name} screen={props.person.screen} view={view} />
  ));
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function PersonPage({ person }: { readonly person: Person }) {
  const [me, setMe] = useState<Me>({ pages: [], services: [], notices: [] });
  const [page, setPage] = useState<string | undefined>(undefined);
  const views = useSyncExternalStore(person.browser.onViews, person.browser.views);
  const refresh = () => person.me().then(setMe);
  useEffect(() => {
    person.me().then(setMe);
  }, [person]);
  const placed = (place: Listing['place']['_type']) =>
    views.filter((view) => listingOf(view).place._type === place);
  const button = (label: string, act: () => Promise<unknown>) => (
    <button
      className="text-left text-sky-700"
      key={label}
      onClick={() => act().then(refresh)}
      type="button"
    >
      {label}
    </button>
  );
  return (
    <div className="grid grid-cols-[14rem_1fr] gap-6">
      <nav className="flex flex-col gap-2">
        {me.pages.map(({ key, title }) => button(title, () => person.openPage(key).then(setPage)))}
        <hr />
        {me.services.map(({ key, title }) => button(title, () => person.startService(key)))}
        <hr />
        {me.notices.map((notice) => (
          <p className="text-sm" key={notice}>
            {notice}
          </p>
        ))}
      </nav>
      <main className="flex flex-col gap-6">
        <Panes person={person} views={placed('Here').filter(({ parent }) => parent === page)} />
        <Section title="Chat">
          <Panes
            person={person}
            views={placed('Here').filter(({ parent }) => parent.startsWith('service:'))}
          />
        </Section>
        <Section title="To do">
          <Panes person={person} views={placed('Todo')} />
        </Section>
        <Section title="Following">
          <Panes person={person} views={placed('Following')} />
        </Section>
      </main>
    </div>
  );
}

export function App(props: {
  readonly people: readonly Member[];
  readonly connect: (person: string) => Person;
}) {
  const [picked, setPicked] = useState(props.people[0]?.id ?? '');
  const [person, setPerson] = useState<Person | undefined>(undefined);
  useEffect(() => {
    const connected = props.connect(picked);
    setPerson(connected);
    return connected.browser.close;
  }, [props, picked]);
  const nameOf = (id: string) => props.people.find((each) => each.id === id)?.name ?? id;
  return (
    <Profiles.Provider value={nameOf}>
      <div className="flex flex-col gap-6 p-6">
        <select onChange={(event) => setPicked(event.target.value)} value={picked}>
          {props.people.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {person === undefined ? null : <PersonPage key={picked} person={person} />}
      </div>
    </Profiles.Provider>
  );
}
