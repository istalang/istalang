/**
 * @vitest-environment happy-dom
 *
 * A page as a person meets it: its title the one level-1 heading (the title it is listed under when
 * it has none), its back link above it and its
 * status beside it, its actions past 3 folding into More (never the primary), each handing on its
 * press at its slot's path, and its children in a body that sets the size class they read.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn } from '../../drawing.test-kit.tsx';
import { DrawingView, textOf } from '../../drawing.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { ListedTitle } from './listed-title.ts';

afterEach(cleanup);

const BODY = 'Approval history';

const page = (over: Partial<Extract<Node, { _type: 'Page' }>> = {}): Node => ({
  _type: 'Page',
  title: 'Request 42',
  description: 'Office chairs for the new room',
  back: [{ _type: 'Link', text: 'Requests', href: '/requests', press: null, external: false }],
  status: [{ _type: 'Badge', label: 'In review', tone: { _type: 'Info' }, dot: false, icon: null }],
  actions: [],
  width: { _type: 'Normal' },
  children: [
    {
      _type: 'Text',
      text: BODY,
      size: { _type: 'Md' },
      tone: { _type: 'Neutral' },
      muted: false,
      strong: false,
      lines: null,
      align: { _type: 'Start' },
    },
  ],
  ...over,
});

describe('a page', () => {
  it('titles itself with the title it is listed under when it has none of its own', () => {
    const actions = { edit: () => Promise.resolve(), press: () => undefined };
    render(
      <ListedTitle.Provider value="Purchases">
        <DrawingView actions={actions} drawing={page({ title: null })} />
      </ListedTitle.Provider>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Purchases');
  });

  it('titles itself with the one level-1 heading, its back link and status around it', () => {
    drawn(page());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Request 42');
    expect(screen.getByRole('link', { name: 'Requests' }).getAttribute('href')).toBe('/requests');
    expect(screen.getByText('In review')).toBeTruthy();
    expect(screen.getByText('Office chairs for the new room')).toBeTruthy();
  });

  it('folds its actions past 3 into More, never the primary, each pressed at its path', () => {
    const { press } = drawn(
      page({
        actions: [
          button('Export'),
          button('Share'),
          button('Print'),
          button('Archive'),
          button('Approve', { variant: { _type: 'Primary' } }),
        ],
      }),
    );
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(press.mock.calls).toEqual([['/actions/3/press']]);
  });

  it('holds its children in a body that sets the size class they read', () => {
    drawn(page());
    expect(screen.getByText(BODY).parentElement?.classList.contains(SIZE_CLASS)).toBe(true);
  });

  it('reads as its title, then its parts', () => {
    expect(textOf(page())).toBe('# Request 42 | [Requests] | [In review] | Approval history');
  });
});
