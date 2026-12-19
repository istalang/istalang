/**
 * The mock platform's page: a person picked, their browser connected to the backend (host/browser),
 * the app's pages and services they are admitted to, and every view moved to them, each in a pane
 * drawing what the view last sent the screen.
 *
 * - **Where a view shows** is its listing's (slots/places.ts): a page's pane, the chat (services'
 *   views), To do and Following.
 * - A pane sends its view `Opened` when it mounts and whenever the browser lists views again, as on
 *   reconnecting, so the view's process gives it fresh props.
 */

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import type { MovedView } from '../../host/executor/messages.ts';
import { Profiles } from '../../uikit/content/avatar/profiles.ts';
import { DrawingView } from '../../uikit/drawing.tsx';
import type { Member } from '../installation/installation.ts';
import type { connectPerson, Me } from './connect.ts';
import { listingOf, type Place, pageViews, placedAt } from './places.ts';
import type { Screen } from './screen.ts';

type Person = ReturnType<typeof connectPerson>;

type Listed = Me['pages'][number];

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
        drawing={output?.drawing ?? null}
      />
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

/** The person's toasts, newest last, each dismissed by a press. */
function Toasts({ toasts }: { readonly toasts: Person['toasts'] }) {
  const shown = useSyncExternalStore(toasts.subscribe, toasts.shown);
  return (
    <ul className="fixed inset-x-0 bottom-4 flex flex-col items-center gap-2">
      {shown.map(({ id, message, tone }) => (
        <li key={id}>
          <button
            className={`rounded-md px-4 py-2 text-sm text-white ${tone === 'Danger' ? 'bg-rose-700' : 'bg-slate-900'}`}
            onClick={() => toasts.dismiss(id)}
            type="button"
          >
            {message}
          </button>
        </li>
      ))}
    </ul>
  );
}

function PersonPage({ person }: { readonly person: Person }) {
  const [me, setMe] = useState<Me>({ pages: [], services: [], notices: [] });
  const [page, setPage] = useState<Listed | undefined>(undefined);
  const views = useSyncExternalStore(person.browser.onViews, person.browser.views);
  const refresh = () => person.me().then(setMe);
  useEffect(() => {
    person.me().then(setMe);
  }, [person]);
  const placed = (place: Place) => placedAt(views, place);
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
        {me.pages.map((listed) =>
          button(listed.title, () =>
            person.openPage(listed.app, listed.key).then(() => setPage(listed)),
          ),
        )}
        <hr />
        {me.services.map(({ app, key, title }) =>
          button(title, () => person.startService(app, key)),
        )}
        <hr />
        {me.notices.map((notice) => (
          <p className="text-sm" key={notice}>
            {notice}
          </p>
        ))}
      </nav>
      <main className="flex flex-col gap-6">
        <Panes person={person} views={page ? pageViews(views, page.app, page.key) : []} />
        <Section title="Chat">
          <Panes person={person} views={placed('Here')} />
        </Section>
        <Section title="To do">
          <Panes person={person} views={placed('Todo')} />
        </Section>
        <Section title="Following">
          <Panes person={person} views={placed('Following')} />
        </Section>
      </main>
      <Toasts toasts={person.toasts} />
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
