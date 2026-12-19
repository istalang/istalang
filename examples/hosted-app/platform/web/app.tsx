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
import { Button } from 'react-aria-components';
import type { MovedView } from '../../host/executor/messages.ts';
import { focusRing } from '../../uikit/actions/button/button.tsx';
import { Profiles } from '../../uikit/content/avatar/profiles.ts';
import { DrawingView } from '../../uikit/drawing.tsx';
import { SIZE_CLASS } from '../../uikit/kit/size-class.ts';
import type { Member } from '../installation/installation.ts';
import type { connectPerson, Me } from './connect.ts';
import { listingOf, type Place, pageViews, placedAt } from './places.ts';
import type { Screen } from './screen.ts';
import { ToastList } from './toast-list.tsx';

type Person = ReturnType<typeof connectPerson>;

type Listed = Me['pages'][number];

function ViewPane({ screen, view }: { readonly screen: Screen; readonly view: MovedView }) {
  useEffect(() => screen.open(view.name), [screen, view]);
  const output = useSyncExternalStore(screen.subscribe, () => screen.output(view.name));
  return (
    <article className={`flex flex-col gap-1 ${SIZE_CLASS}`}>
      <h3 className="font-mono font-medium text-badge text-ink-3 uppercase tracking-wider">
        {listingOf(view).title}
      </h3>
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
      <h2 className="font-semibold text-ink-1 text-pane-title">{title}</h2>
      {children}
    </section>
  );
}

function PersonPage({ person }: { readonly person: Person }) {
  const [me, setMe] = useState<Me>({ pages: [], services: [], notices: [] });
  const [page, setPage] = useState<Listed | undefined>(undefined);
  const views = useSyncExternalStore(person.browser.views.listen, person.browser.views.get);
  const refresh = () => person.me().then(setMe);
  useEffect(() => {
    person.me().then(setMe);
  }, [person]);
  const placed = (place: Place) => placedAt(views, place);
  const button = (label: string, act: () => Promise<unknown>) => (
    <Button
      className={`rounded-(--radius) px-3 py-2 text-start text-row text-ink-2 hover:bg-surface-container-low hover:text-ink-1 ${focusRing}`}
      key={label}
      onPress={() => act().then(refresh)}
    >
      {label}
    </Button>
  );
  return (
    <div className="grid min-h-dvh md:grid-cols-[14.5rem_1fr]">
      <nav className="flex flex-col gap-1 border-hairline bg-inner-nav p-3 max-md:border-b md:border-e">
        {me.pages.map((listed) =>
          button(listed.title, () =>
            person.openPage(listed.app, listed.key).then(() => setPage(listed)),
          ),
        )}
        <hr className="my-2 border-hairline" />
        {me.services.map(({ app, key, title }) =>
          button(title, () => person.startService(app, key)),
        )}
        <hr className="my-2 border-hairline" />
        {me.notices.map((notice) => (
          <p className="px-3 text-ink-3 text-sm" key={notice}>
            {notice}
          </p>
        ))}
      </nav>
      <main className="flex flex-col gap-8 p-4 md:p-8">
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
      <ToastList toasts={person.toasts} />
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
      <div className="flex flex-col">
        <select
          aria-label="Person"
          className="m-3 self-start rounded-(--radius) border border-hairline-control bg-surface-elevated px-3 py-2 text-row"
          onChange={(event) => setPicked(event.target.value)}
          value={picked}
        >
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
