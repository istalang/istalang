/**
 * The renderer's end of a person's views (contract/screen.ista): the endpoint `"screen"` of their
 * browser's executor, keeping each view's latest `Output` by the view's name, and what a pane sends
 * a view: `Opened` when it shows it, an `Event` for an edit or a press.
 */

import type { Executor } from '../../host/executor/executor.ts';
import type { Drawing } from '../components/nodes.ts';

export interface Output {
  readonly drawing: Drawing;
  readonly refused: string | null;
}

export type Screen = ReturnType<typeof screenOf>;

export function screenOf(executor: Executor) {
  const outputs = new Map<string, Output>();
  const listeners = new Set<() => void>();
  executor.listen('screen', ({ from, body }) => {
    outputs.set(from, body as Output);
    for (const listener of listeners) {
      listener();
    }
  });
  const input = (view: string, body: unknown) => executor.send({ to: view, from: 'screen', body });
  return {
    output: (view: string) => outputs.get(view),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open: (view: string) => input(view, { _type: 'Opened' }),
    /** Settles once the view drew the edit. */
    edit: (view: string, node: string, value: unknown) => {
      input(view, { _type: 'Event', node, value });
      return executor.idle();
    },
    press: (view: string, node: string) => input(view, { _type: 'Event', node, value: null }),
  };
}
