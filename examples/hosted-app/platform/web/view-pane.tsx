/**
 * One view, open in the person's tab (bridge/mirror/index.ts) and drawn by the components: what the
 * page shows of a page, an Inbox entry or a chat view.
 *
 * - **Every edit and press is an input** to the view's instance, run in the tab, its document posted
 *   after: what it means is the instance's. Keystroke debouncing is the UI's concern; the inputs here
 *   are sent as they come, each its own door call.
 * - **A refusal** (an input in error, a closed view, a document another tab moved first) is shown in
 *   words; a view the app closed draws its `Closed` node.
 * - **The drawing is the tab's**, changed by its inputs and pushes, which announce each change: the
 *   pane redraws on that alone (`useSyncExternalStore`), and tells the page (`onChanged`), whose
 *   Inbox the change may have touched.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Json, ViewKey } from '../../bridge/contract.ts';
import type { Tab } from '../../bridge/mirror/index.ts';
import type { OpenedView } from '../../bridge/mirror/view.ts';
import { DrawingView } from '../components/views.tsx';
import { failure } from './failure.ts';

/** The view as far as it is open: opening, refused, or open. */
type Showing =
  | { readonly _type: 'Opening' }
  | { readonly _type: 'Refused'; readonly why: string }
  | { readonly _type: 'Open'; readonly opened: OpenedView };

const texts = {
  opening: (title: string) => `Opening ${title}…`,
};

export interface ViewPaneProps {
  readonly tab: Tab;
  readonly view: ViewKey;
  readonly title: string;
  /** Called after each change to the view, which may change what the person sees around it. */
  readonly onChanged: () => void;
}

/** `view` open in `tab` while the pane shows it; on leaving, it stops listening. */
function useOpened(tab: Tab, view: ViewKey, onFailed: (error: unknown) => void): Showing {
  const [showing, setShowing] = useState<Showing>({ _type: 'Opening' });
  const failed = useRef(onFailed);
  failed.current = onFailed;
  useEffect(() => {
    let live = true;
    let open: OpenedView | undefined;
    tab.open(view).then((result) => {
      if (result._type === 'Refused') {
        setShowing(result);
      } else if (live) {
        open = result;
        setShowing({ _type: 'Open', opened: result });
      } else {
        result.close();
      }
    }, failed.current);
    return () => {
      live = false;
      open?.close();
    };
  }, [tab, view]);
  return showing;
}

/** An open view: drawn as its tab changes it, edited and pressed through the tab. */
function OpenView({
  opened,
  report,
  onChanged,
}: {
  readonly opened: OpenedView;
  /** Tells the person why an input was refused, or what failed. */
  readonly report: (message: string | undefined) => void;
  readonly onChanged: () => void;
}) {
  const version = useSyncExternalStore(opened.subscribe, opened.version);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each new version is a change to tell of.
  useEffect(onChanged, [version]);
  const run = (node: string, value: Json) => {
    opened.input({ _type: 'Event', node, value }).then(
      (refused) => report(refused ?? undefined),
      (error: unknown) => report(failure(error)),
    );
  };
  return (
    <DrawingView
      actions={{ edit: run, press: (path) => run(path, null) }}
      drawing={opened.drawing()}
    />
  );
}

export function ViewPane({ tab, view, title, onChanged }: ViewPaneProps) {
  const [message, setMessage] = useState<string | undefined>(undefined);
  const showing = useOpened(tab, view, (error) => setMessage(failure(error)));
  if (showing._type === 'Opening') {
    return <p className="text-slate-500">{texts.opening(title)}</p>;
  }
  if (showing._type === 'Refused') {
    return <p className="text-rose-700">{showing.why}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <OpenView onChanged={onChanged} opened={showing.opened} report={setMessage} />
      {message === undefined ? null : (
        <p className="text-slate-700 text-sm" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
