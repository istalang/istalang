/**
 * One view, open in the person's tab (host/client/tab.ts) and drawn by the kit's renderer: what the
 * page shows of a page, an Inbox entry or a chat view.
 *
 * - **Edits stay in the tab**: an edit only patches the drawing, unless the copy lacks a query, which
 *   the tab fetches. A synced state's edits settle after its debounce (the input's `syncMs`), each
 *   edit restarting it; leaving the view settles what is pending at once.
 * - **A press** shows its typed outcome, worded here; pushes redraw, and a `Close` says the view is
 *   closed. Both tell the page (`onChanged`), whose Inbox they may have changed.
 * - The drawing is the tab's, changed in place: a redraw is a counter bumped after each feed.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { InputNode } from '../../appkit/renderer/nodes.ts';
import { type ByType, byType } from '../../appkit/renderer/variants.ts';
import { DrawingView } from '../../appkit/renderer/views.tsx';
import type { OpenedView, Tab } from '../client/tab.ts';
import type { Json, Outcome, Push, Reply, ViewKey } from '../wire.ts';
import { failure } from './failure.ts';

const outcomeMessages: ByType<Outcome, string> = {
  Refused: ({ why }) => why,
  Responded: ({ taken }) => (taken ? 'Done.' : 'This view takes no answer now.'),
  Called: ({ state }) =>
    ({
      running: 'Started.',
      returned: 'Done.',
      panicked: 'It failed.',
      unanswered: 'It got no answer.',
    })[state],
};

/** What a press's reply tells the person. */
const pressMessages: ByType<Reply, string | undefined> = {
  Refused: ({ why }) => why,
  Answered: ({ outcome }) => outcome && byType(outcomeMessages, outcome),
  Opened: () => undefined,
};

/** The view as far as it is open: opening, refused, or open (and maybe since closed). */
type Showing =
  | { readonly _type: 'Opening' }
  | { readonly _type: 'Refused'; readonly why: string }
  | { readonly _type: 'Open'; readonly opened: OpenedView };

const texts = {
  opening: (title: string) => `Opening ${title}…`,
  closed: 'This view is closed.',
};

export interface ViewPaneProps {
  readonly tab: Tab;
  readonly view: ViewKey;
  readonly title: string;
  /** Called after a press or a push, either of which may change what the person sees around it. */
  readonly onChanged: () => void;
}

/** The debounce of `tab`'s synced edits: settling them after a while, or at once. */
function settlingOf(tab: Tab, onFailed: (error: unknown) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = (opened: OpenedView) => {
    clearTimeout(timer);
    timer = undefined;
    return tab.settle(opened);
  };
  return {
    now,
    after: (opened: OpenedView, ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        now(opened).catch(onFailed);
      }, ms);
    },
  };
}

type Settling = ReturnType<typeof settlingOf>;

/** What the pane hears of an open view: each push to it, and a call that failed. */
interface Hearing {
  readonly onPushed: (push: Push) => void;
  readonly onFailed: (error: unknown) => void;
}

/**
 * `view` open in `tab` while the pane shows it; on leaving, it stops listening and its pending
 * synced edits settle at once.
 */
function useOpened(tab: Tab, view: ViewKey, settling: Settling, hearing: Hearing): Showing {
  const [showing, setShowing] = useState<Showing>({ _type: 'Opening' });
  // A push calls back long after the render that opened the view: it reads the latest callbacks.
  const callbacks = useRef(hearing);
  callbacks.current = hearing;
  useEffect(() => {
    let live = true;
    let open: OpenedView | undefined;
    tab
      .open(view, (push) => callbacks.current.onPushed(push))
      .then((result) => {
        if (!('drawing' in result)) {
          setShowing({ _type: 'Refused', why: result.why });
        } else if (live) {
          open = result;
          setShowing({ _type: 'Open', opened: result });
        } else {
          result.close();
        }
      }, callbacks.current.onFailed);
    return () => {
      live = false;
      if (open !== undefined) {
        open.close();
        settling.now(open).catch(callbacks.current.onFailed);
      }
    };
  }, [tab, view, settling]);
  return showing;
}

const counted = (count: number) => count + 1;

export function ViewPane({ tab, view, title, onChanged }: ViewPaneProps) {
  const [closed, setClosed] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [, setDrawn] = useState(0);
  const failed = (error: unknown) => setMessage(failure(error));
  const settling = useMemo(() => settlingOf(tab, (error) => setMessage(failure(error))), [tab]);
  const showing = useOpened(tab, view, settling, {
    onPushed: (push) => {
      if (push._type === 'Close') {
        setClosed(true);
      }
      setDrawn(counted);
      onChanged();
    },
    onFailed: failed,
  });
  if (showing._type === 'Opening') {
    return <p className="text-slate-500">{texts.opening(title)}</p>;
  }
  if (showing._type === 'Refused') {
    return <p className="text-rose-700">{showing.why}</p>;
  }
  const { opened } = showing;
  const edit = (input: InputNode, value: Json) => {
    tab.edit(opened, input, value).then(() => setDrawn(counted), failed);
    if (input.syncMs !== null) {
      settling.after(opened, Number(input.syncMs));
    }
  };
  const press = (path: string) => {
    tab.press(opened, path).then((reply) => {
      setMessage(byType(pressMessages, reply));
      onChanged();
    }, failed);
  };
  return (
    <div className="flex flex-col gap-4">
      {closed ? (
        <p className="rounded-md bg-slate-100 px-3 py-2 text-slate-600 text-sm" role="status">
          {texts.closed}
        </p>
      ) : null}
      <DrawingView actions={{ edit, press }} drawing={opened.drawing} />
      {message === undefined ? null : (
        <p className="text-slate-700 text-sm" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
