/**
 * The mock platform's page: a person picked, their browser connected to the backend (host/browser),
 * the app's pages and services they are admitted to, and every view moved to them, each in a pane
 * drawing what the view last sent the screen.
 *
 * - **Where a view shows** is its listing's (slots/places.ts): a page's pane, the chat (services'
 *   views), To do and Following.
 * - A pane sends its view `Opened` when it mounts and whenever the browser lists views again, as on
 *   reconnecting, so the view's process gives it fresh props.
 * - A pane draws its view and the modal over it (view-drawing.tsx), under the title the view is
 *   listed under (`ListedTitle`), which the kit's Page shows: a page's pane draws no title of its
 *   own, so a page's title shows once; elsewhere (the chat, To do) the pane names its view.
 * - **A page's pane has no padding of its own**: the kit's Page pads itself by its size class, so
 *   its body is as wide as the design's (a page 840 wide is wide). The menu is a sidebar from `lg`
 *   and a row of links above the pane below it, so a tablet's page reads regular, as the design's
 *   AppShell with its icon rail does.
 */

import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from 'react-aria-components';
import type { MovedView } from '../../host/executor/messages.ts';
import { focusRing } from '../../uikit/actions/button/button.tsx';
import { Profiles } from '../../uikit/content/avatar/profiles.ts';
import { SIZE_CLASS } from '../../uikit/kit/styling/size-class.ts';
import { ListedTitle } from '../../uikit/layout/page/listed-title.ts';
import type { Member } from '../installation/installation.ts';
import type { connectPerson, Me } from './connect.ts';
import { listingOf, type Place, pageViews, placedAt } from './places.ts';
import type { Screen } from './screen.ts';
import { ToastList } from './toast-list.tsx';
import { ViewDrawing } from './view-drawing.tsx';

type Person = ReturnType<typeof connectPerson>;

type Listed = Me['pages'][number];

/** A view in its pane; `named` when the pane shows its title above it (not on its page). */
function ViewPane({
  screen,
  view,
  named,
}: {
  readonly screen: Screen;
  readonly view: MovedView;
  readonly named: boolean;
}) {
  const { title } = listingOf(view);
  return (
    <article className={`flex flex-col gap-1 ${SIZE_CLASS}`}>
      {named ? (
        <h3 className="px-4 font-mono font-medium text-badge text-ink-3 uppercase tracking-wider md:px-8">
          {title}
        </h3>
      ) : null}
      <ListedTitle.Provider value={title}>
        <ViewDrawing listed={view} name={view.name} screen={screen} />
      </ListedTitle.Provider>
    </article>
  );
}

function Panes(props: {
  readonly person: Person;
  readonly views: readonly MovedView[];
  readonly named: boolean;
}) {
  return props.views.map((view) => (
    <ViewPane key={view.name} named={props.named} screen={props.person.screen} view={view} />
  ));
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 px-4 md:px-8 [&_h3]:px-0">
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
    <div className="grid min-h-dvh lg:grid-cols-[14.5rem_1fr]">
      <nav className="flex gap-1 overflow-x-auto border-hairline bg-inner-nav p-3 max-lg:border-b max-lg:[&>*]:shrink-0 max-lg:[&>hr]:hidden lg:flex-col lg:border-e">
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
      <main className="flex min-w-0 flex-col gap-8 py-4 md:py-8">
        <Panes
          named={false}
          person={person}
          views={page ? pageViews(views, page.app, page.key) : []}
        />
        <Section title="Chat">
          <Panes named={true} person={person} views={placed('Here')} />
        </Section>
        <Section title="To do">
          <Panes named={true} person={person} views={placed('Todo')} />
        </Section>
        <Section title="Following">
          <Panes named={true} person={person} views={placed('Following')} />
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
