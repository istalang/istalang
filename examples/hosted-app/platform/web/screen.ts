/**
 * The renderer's end of a person's views (uikit/kit/screen.ista): the endpoint `"screen"` of their
 * browser's executor, keeping each view's latest `Output` by the view's name (an observable map,
 * nanostores'), and what a pane sends a view: `Opened` when it shows it, an `Event` for an edit or a
 * press.
 */

import { map } from 'nanostores';
import type { Executor } from '../../host/executor/executor.ts';
import type { Node } from '../../uikit/components.ts';

export interface Output {
  readonly drawing: Node;
}

export type Screen = ReturnType<typeof screenOf>;

export function screenOf(executor: Executor) {
  const outputs = map<Record<string, Output>>({});
  executor.listen('screen', ({ from, body }) => outputs.setKey(from, body as Output));
  const input = (view: string, body: unknown) => executor.send({ to: view, from: 'screen', body });
  return {
    output: (view: string): Output | undefined => outputs.get()[view],
    subscribe: outputs.listen,
    open: (view: string) => input(view, { _type: 'Opened' }),
    /** Settles once the view drew the edit. */
    edit: (view: string, node: string, value: unknown) => {
      input(view, { _type: 'Event', node, value });
      return executor.idle();
    },
    press: (view: string, node: string) => input(view, { _type: 'Event', node, value: null }),
  };
}
