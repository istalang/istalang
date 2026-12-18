/**
 * One view, open in the person's tab (bridge/client/tab.ts) and drawn by the kit's components: what the
 * page shows of a page, an Inbox entry or a chat view.
 *
 * - **Edits stay in the tab**: an edit only patches the drawing, unless the copy lacks a query, which
 *   the tab fetches. Each synced state's edits settle after its own debounce (the input's `syncMs`),
 *   each edit to it restarting it; leaving the view settles what is pending at once. The debounce is
 *   the page's: keystroke timing is the UI's concern, not the protocol's (design.md §2).
 * - **A press** shows its typed outcome, worded here; a `Close` pushed says the view is closed and
 *   draws it inert, its controls disabled, since its copy on the server takes no more events. Both
 *   tell the page (`onChanged`), whose Inbox they may have changed.
 * - **The drawing is the tab's**, changed in place by its feeds, which announce each change: the
 *   pane redraws on that alone (`useSyncExternalStore`), whatever caused the feed.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { OpenedView, Tab } from '../../bridge/client/tab.ts';
import { type ByType, byType } from '../../bridge/variants.ts';
import type { Outcome, Push, Reply, ViewKey } from '../../bridge/wire.ts';
import type { InputNode } from '../components/nodes.ts';
import { DrawingView } from '../components/views.tsx';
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

/** The view as far as it is open: opening, refused, or open. */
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

/** The debounce of `tab`'s synced edits, one per state: settling one after a while, or all at once. */
function settlingOf(tab: Tab, onFailed: (error: unknown) => void) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    now: (opened: OpenedView) => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      return tab.settle(opened);
    },
    after: (opened: OpenedView, state: string, ms: number) => {
      clearTimeout(timers.get(state));
      timers.set(
        state,
        setTimeout(() => {
          timers.delete(state);
          tab.settle(opened, state).catch(onFailed);
        }, ms),
      );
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
        if (!live) {
          if ('drawing' in result) {
            result.close();
          }
        } else if ('drawing' in result) {
          open = result;
          setShowing({ _type: 'Open', opened: result });
        } else {
          setShowing({ _type: 'Refused', why: result.why });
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

/** An open view: drawn as its tab's feeds change it, edited and pressed through the tab. */
function OpenView({
  tab,
  opened,
  closed,
  settling,
  report,
}: {
  readonly tab: Tab;
  readonly opened: OpenedView;
  /** Whether it closed: its last drawing stays, taking nothing. */
  readonly closed: boolean;
  readonly settling: Settling;
  /** Tells the person what a press did, or what failed. */
  readonly report: (message: string | undefined) => void;
}) {
  useSyncExternalStore(opened.subscribe, opened.version);
  const failed = (error: unknown) => report(failure(error));
  const edit = <I extends InputNode>(input: I, value: I['value']) => {
    tab.edit(opened, input, value).catch(failed);
    if (input.syncMs !== null) {
      settling.after(opened, input.key, Number(input.syncMs));
    }
  };
  const press = (path: string) => {
    tab.press(opened, path).then((reply) => report(byType(pressMessages, reply)), failed);
  };
  return <DrawingView actions={closed ? undefined : { edit, press }} drawing={opened.drawing} />;
}

export function ViewPane({ tab, view, title, onChanged }: ViewPaneProps) {
  const [closed, setClosed] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const settling = useMemo(() => settlingOf(tab, (error) => setMessage(failure(error))), [tab]);
  const showing = useOpened(tab, view, settling, {
    onPushed: (push) => {
      if (push._type === 'Close') {
        setClosed(true);
      }
      onChanged();
    },
    onFailed: (error) => setMessage(failure(error)),
  });
  if (showing._type === 'Opening') {
    return <p className="text-slate-500">{texts.opening(title)}</p>;
  }
  if (showing._type === 'Refused') {
    return <p className="text-rose-700">{showing.why}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {closed ? (
        <p className="rounded-md bg-slate-100 px-3 py-2 text-slate-600 text-sm" role="status">
          {texts.closed}
        </p>
      ) : null}
      <OpenView
        closed={closed}
        opened={showing.opened}
        report={(reported) => {
          setMessage(reported);
          onChanged();
        }}
        settling={settling}
        tab={tab}
      />
      {message === undefined ? null : (
        <p className="text-slate-700 text-sm" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
