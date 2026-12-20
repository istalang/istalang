/**
 * The mock platform's page: a person picked, their browser connected to the backend (host/browser),
 * and the shell (shell/shell.tsx) around what they opened: the Chat (chat-page.tsx) or one of the pages
 * they are admitted to, each view drawing what it last sent the screen.
 *
 * - **Where a view shows** is its listing's (places.ts): a page's pane, the chat (services' views),
 *   To do and Following.
 * - A view is sent `Opened` when it mounts and whenever the browser lists views again, as on
 *   reconnecting, so the view's process gives it fresh props (view-drawing.tsx).
 * - **Toasts sit outside the shell**, over the whole window: the stage's card moves as pages
 *   change, and a fixed toast inside it would move with it.
 * - **A page's pane draws its view alone**: the view's own Page gives it its title (the one it is
 *   listed under, unless it writes its own) and its padding.
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Profiles } from '../../uikit/content/avatar/profiles.ts';
import type { Member } from '../installation/installation.ts';
import { ChatPage } from './chat-page.tsx';
import type { connectPerson, Me } from './connect.ts';
import { pageViews, placedAt } from './places.ts';
import { type Current, Shell } from './shell/shell.tsx';
import { ToastList } from './toasts/toast-list.tsx';
import { ListedViewDrawing } from './view-drawing.tsx';

type Person = ReturnType<typeof connectPerson>;

const NOTHING: Me = { apps: [], pages: [], services: [], notices: [] };

function PersonPage(props: {
  readonly person: Person;
  readonly people: readonly Member[];
  readonly picked: string;
  readonly pick: (person: string) => void;
}) {
  const { person } = props;
  const [me, setMe] = useState<Me>(NOTHING);
  const [current, setCurrent] = useState<Current>({ kind: 'Chat' });
  const views = useSyncExternalStore(person.browser.views.listen, person.browser.views.get);
  useEffect(() => {
    person.me().then(setMe);
  }, [person]);
  const open = (next: Current) => {
    setCurrent(next);
    if (next.kind === 'Page') {
      person.openPage(next.app, next.key);
    }
  };
  const todo = placedAt(views, 'Todo');
  return (
    <>
      <Shell
        apps={me.apps}
        current={current}
        notices={me.notices}
        open={open}
        pages={me.pages}
        people={props.people}
        person={props.picked}
        pick={props.pick}
        waiting={todo.length}
      >
        {current.kind === 'Chat' ? (
          <ChatPage
            following={placedAt(views, 'Following')}
            here={placedAt(views, 'Here')}
            screen={person.screen}
            services={me.services}
            start={({ app, key }) => person.startService(app, key)}
            todo={todo}
          />
        ) : (
          pageViews(views, current.app, current.key).map((view) => (
            <ListedViewDrawing key={view.name} screen={person.screen} view={view} />
          ))
        )}
      </Shell>
      <ToastList toasts={person.toasts} />
    </>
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
      {person === undefined ? null : (
        <PersonPage
          key={picked}
          person={person}
          people={props.people}
          pick={setPicked}
          picked={picked}
        />
      )}
    </Profiles.Provider>
  );
}
