/**
 * The renderer's end of a person's views (uikit/kit/screen.ista): the endpoint `"screen"` of their
 * browser's executor, keeping each view's latest `Output` by the view's name (an observable map,
 * nanostores'), and what a pane sends a view: `Opened` when it shows it, an `Event` for an edit or a
 * press, `Dismissed` when the person closes the dialog a modal view shows in.
 */

import { map } from 'nanostores';
import type { z } from 'zod';
import type { Executor } from '../../host/executor/executor.ts';
import type { Node } from '../../uikit/components.ts';
import type { size } from '../../uikit/values/size/size.schema.ts';

/** A modal over a view (uikit/kit/screen.ista `Covering`): the view drawn in it, and its dialog. */
export interface Covering {
  readonly view: string;
  readonly title: string;
  readonly description: string | null;
  readonly size: z.output<typeof size>;
}

export interface Output {
  readonly drawing: Node;
  readonly covered: Covering | null;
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
    dismiss: (view: string) => input(view, { _type: 'Dismissed' }),
  };
}
