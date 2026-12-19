/**
 * Drawings for the renderer's tests (drawing.test.tsx, inputs/field/typed-field.test.tsx, the
 * frames' tests, records/table/table.test.tsx, the data components' tests): nodes as they cross,
 * built with the kit's defaults and only what a test means overridden, and a drawing rendered with
 * the edits and presses it hands on recorded.
 */

import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { buttonUi } from './actions/button/button.tsx';
import type { Node } from './components.ts';
import { DrawingView } from './drawing.tsx';
import type { Child } from './kit/ui.ts';

/** What every input's frame holds, its label aside. */
export const frame = {
  help: null,
  error: null,
  required: false,
  disabled: false,
  readOnly: false,
  span: { _type: 'Cell' },
} as const;

type NodeOf<T extends Node['_type']> = Extract<Node, { _type: T }>;

/** A number input labelled `Days`, of 5 between 1 and 10. */
export const numberInput = (over: Partial<NodeOf<'NumberInput'>> = {}): Node => ({
  _type: 'NumberInput',
  ...frame,
  label: 'Days',
  value: 5n,
  format: { _type: 'Number' },
  currency: null,
  min: 1n,
  max: 10n,
  step: 1n,
  unit: null,
  stepper: false,
  ...over,
});

export const button = (label: string, over: Partial<NodeOf<'Button'>> = {}): Node => ({
  _type: 'Button',
  label,
  press: true,
  variant: { _type: 'Secondary' },
  size: { _type: 'Md' },
  icon: null,
  loading: false,
  disabled: false,
  ...over,
});

/** A button nested in something, drawn: its node and its element, pressing `press`. */
export const buttonChild = (label: string, primary = false, press = vi.fn()): Child => {
  const node = button(label, { variant: { _type: primary ? 'Primary' : 'Secondary' } });
  const props = { ...(node as NodeOf<'Button'>), press };
  return {
    path: `/${label}`,
    node,
    element: (
      <span className="contents" key={label}>
        {buttonUi.view(props)}
      </span>
    ),
  };
};

/** A menu item labelled `label`. */
export const menuItem = (label: string): Node => ({
  _type: 'MenuItem',
  label,
  press: true,
  icon: null,
  danger: false,
  disabled: false,
  shortcut: null,
});

/** A card titled `Box`, empty. */
export const card = (over: Partial<NodeOf<'Card'>> = {}): Node => ({
  _type: 'Card',
  title: 'Box',
  description: null,
  actions: [],
  footer: [],
  variant: { _type: 'Default' },
  press: null,
  loading: false,
  children: [],
  ...over,
});

/** Plain text reading `shown`. */
export const textNode = (shown: string): Node => ({
  _type: 'Text',
  text: shown,
  size: { _type: 'Md' },
  tone: { _type: 'Neutral' },
  muted: false,
  strong: false,
  lines: null,
  align: { _type: 'Start' },
});

/** An avatar of `person`, drawn as the platform's profiles name them. */
export const avatar = (person: string): Node => ({
  _type: 'Avatar',
  person,
  size: { _type: 'Md' },
  showName: false,
});

/** `drawing` rendered, with the edits and presses it hands on, and drawn again as its view would
 * (`redraw`). */
export function drawn(drawing: Node) {
  const edit = vi.fn<(path: string, value: unknown) => Promise<unknown>>(() => Promise.resolve());
  const press = vi.fn<(path: string) => void>();
  const { container, rerender } = render(
    <DrawingView actions={{ edit, press }} drawing={drawing} />,
  );
  const redraw = (next: Node) => rerender(<DrawingView actions={{ edit, press }} drawing={next} />);
  return { edit, press, container, redraw };
}
