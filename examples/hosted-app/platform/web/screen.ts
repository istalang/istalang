/**
 * The renderer's end of a person's views (uikit/kit/screen.schema.ts): the endpoint `"screen"` of their
 * browser's executor, keeping each view's latest `Output` by the view's name (an observable map,
 * nanostores'), and what a pane sends a view: `Opened` when it shows it, an `Event` for an edit or a
 * press, `Dismissed` when the person closes the dialog a modal view shows in.
 */

import { map } from 'nanostores';
import type { z } from 'zod';
import type { Executor } from '../../host/executor/executor.ts';
import type { covering, input, output } from '../../uikit/kit/screen.schema.ts';

export type Covering = z.output<typeof covering>;
export type Output = z.output<typeof output>;
type Input = z.output<typeof input>;

export type Screen = ReturnType<typeof screenOf>;

export function screenOf(executor: Executor) {
  const outputs = map<Record<string, Output>>({});
  executor.listen('screen', ({ from, body }) => outputs.setKey(from, body as Output));
  const send = (view: string, body: Input) => executor.send({ to: view, from: 'screen', body });
  return {
    output: (view: string): Output | undefined => outputs.get()[view],
    subscribe: outputs.listen,
    open: (view: string) => send(view, { _type: 'Opened' }),
    /** Settles once the view drew the edit. */
    edit: (view: string, node: string, value: unknown) => {
      send(view, { _type: 'Event', node, value });
      return executor.idle();
    },
    press: (view: string, node: string) => send(view, { _type: 'Event', node, value: null }),
    dismiss: (view: string) => send(view, { _type: 'Dismissed' }),
  };
}
