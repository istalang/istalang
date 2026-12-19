/**
 * @vitest-environment happy-dom
 *
 * A list seen through the drawing as a person meets it: an item is pressed anywhere through its
 * title, its trailing buttons pressed on their own; an Avatar leads in place of the icon; it draws
 * what every collection does below: placeholders while it loads with nothing yet, `empty` when it
 * holds nothing and isn't loading, a pager.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { avatar, button, drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

type NodeOf<T extends Node['_type']> = Extract<Node, { _type: T }>;

const item = (title: string, over: Partial<NodeOf<'ListItem'>> = {}): Node => ({
  _type: 'ListItem',
  title,
  description: null,
  icon: null,
  press: null,
  leading: [],
  trailing: [],
  ...over,
});

const list = (items: Node[], over: Partial<NodeOf<'List'>> = {}): Node => ({
  _type: 'List',
  page: null,
  pageSize: 25n,
  total: null,
  loading: false,
  empty: [button('New request')],
  items,
  ...over,
});

describe('a list item', () => {
  it('is pressed through its title, its trailing buttons on their own', () => {
    const { press } = drawn(list([item('Laptop', { press: true, trailing: [button('Approve')] })]));
    fireEvent.click(screen.getByRole('button', { name: 'Laptop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(press.mock.calls).toEqual([['/items/0/press'], ['/items/0/trailing/0/press']]);
  });

  it('is no button when it has no press', () => {
    drawn(list([item('Laptop', { description: 'Two days ago' })]));
    expect(screen.queryByRole('button', { name: 'Laptop' })).toBeNull();
    expect(screen.getByText('Two days ago')).not.toBeNull();
  });

  it('is led by its Avatar in place of its icon', () => {
    const { container } = drawn(
      list([item('Laptop', { icon: { _type: 'Inbox' }, leading: [avatar('Sara Ahmadi')] })]),
    );
    expect(screen.getByText('SA')).not.toBeNull();
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe("a list on the collections' foot", () => {
  it('shows its empty content when it holds nothing, placeholders instead while loading', () => {
    drawn(list([]));
    expect(screen.getByRole('button', { name: 'New request' })).not.toBeNull();
    cleanup();
    const { container } = drawn(list([], { loading: true }));
    expect(screen.queryByRole('button', { name: 'New request' })).toBeNull();
    expect(
      container.querySelector('[aria-hidden="true"].motion-safe\\:animate-pulse'),
    ).not.toBeNull();
  });

  it('pages through a pager, handing on the page at its path', () => {
    const { edit } = drawn(list([item('Laptop')], { page: 1n, total: 60n }));
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(edit.mock.calls).toEqual([['/page', 2n]]);
  });
});
