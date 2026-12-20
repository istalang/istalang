/**
 * @vitest-environment happy-dom
 *
 * A table seen through the drawing as a person meets it: a row's box toggles its id in the ids
 * selected, and the selection's actions show only while rows are selected; it draws the kit's
 * frames: a row's actions open in a menu, its `empty` shows when it has no row, a paged one has a
 * pager; a pressable row stays a row, pressed through its primary cell, its box and menu on their
 * own.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn, menuItem, textNode } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

/** Any width class, which an auto column has none of. */
const ANY_WIDTH = /\bw-/u;

const row = (id: string, actions: Node[] = []): Node => ({
  _type: 'TableRow',
  id,
  press: null,
  actions,
  cells: [button(`open ${id}`)],
});

const table = (
  selected: string[] | null,
  over: Partial<Extract<Node, { _type: 'Table' }>> = {},
): Node => ({
  _type: 'Table',
  columns: [
    {
      header: 'Name',
      align: { _type: 'Start' },
      width: { _type: 'Auto' },
      priority: { _type: 'High' },
      sortBy: null,
    },
  ],
  selection: selected,
  selectionActions: [button('Delete')],
  sort: null,
  page: null,
  pageSize: 25n,
  total: null,
  loading: false,
  empty: [],
  rows: [row('a'), row('b')],
  ...over,
});

describe('a table with a selection', () => {
  it('toggles a row id in the ids selected, at the selection path', () => {
    const { edit } = drawn(table(['a']));
    fireEvent.click(screen.getByLabelText('Select b'));
    fireEvent.click(screen.getByLabelText('Select a'));
    expect(edit.mock.calls).toEqual([
      ['/selection', ['a', 'b']],
      ['/selection', []],
    ]);
  });

  it('routes a selection action at its slot path, shown only while rows are selected', () => {
    const { press } = drawn(table(['b']));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(press.mock.calls).toEqual([['/selectionActions/0/press']]);
    cleanup();
    drawn(table([]));
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });
});

describe("a table on the kit's frames", () => {
  it("opens a row's actions in a menu and hands on the one pressed at its path", () => {
    const { press } = drawn(table(null, { rows: [row('a', [menuItem('Archive')])] }));
    fireEvent.click(screen.getByRole('button', { name: 'Row actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(press.mock.calls).toEqual([['/rows/0/actions/0/press']]);
  });

  it('has no actions column when no row has actions', () => {
    const { container } = drawn(table(null));
    expect(screen.queryByRole('columnheader', { name: 'Actions' })).toBeNull();
    expect(container.querySelectorAll('tbody tr:first-child td')).toHaveLength(1);
  });

  it('shows its empty state when it has no row', () => {
    drawn(
      table(null, {
        rows: [],
        empty: [
          {
            _type: 'EmptyState',
            title: 'No requests yet',
            description: null,
            icon: { _type: 'Inbox' },
            action: [],
          },
        ],
      }),
    );
    expect(screen.getByText('No requests yet')).toBeTruthy();
  });

  it('pages through the pager', () => {
    const { edit } = drawn(table(null, { page: 1n, total: 60n }));
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(edit.mock.calls).toEqual([['/page', 2n]]);
  });
});

describe('a pressable row', () => {
  it('stays a row, pressed through its primary cell, its box and its menu on their own', () => {
    const primary = {
      header: 'Name',
      align: { _type: 'Start' as const },
      width: { _type: 'Auto' as const },
      priority: { _type: 'Primary' as const },
      sortBy: null,
    };
    const pressable: Node = {
      _type: 'TableRow',
      id: 'a',
      press: true,
      actions: [menuItem('Archive')],
      cells: [textNode('Laptop')],
    };
    const { press, edit } = drawn(table([], { columns: [primary], rows: [pressable] }));
    expect(screen.getAllByRole('row')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Laptop' }));
    fireEvent.click(screen.getByLabelText('Select a'));
    fireEvent.click(screen.getByRole('button', { name: 'Row actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(press.mock.calls).toEqual([['/rows/0/press'], ['/rows/0/actions/0/press']]);
    expect(edit.mock.calls).toEqual([['/selection', ['a']]]);
  });
});

describe("a table's column widths", () => {
  it('draws each column at its relative width', () => {
    const column = (header: string, width: 'Auto' | 'Narrow' | 'Wide') => ({
      header,
      align: { _type: 'Start' as const },
      width: { _type: width },
      priority: { _type: 'High' as const },
      sortBy: null,
    });
    drawn(
      table(null, {
        columns: [column('Id', 'Narrow'), column('Title', 'Wide'), column('Note', 'Auto')],
      }),
    );
    const [id, title, note] = screen.getAllByRole('columnheader');
    expect(id?.className).toContain('w-0');
    expect(title?.className).toContain('w-2/5');
    expect(note?.className).not.toMatch(ANY_WIDTH);
  });
});

describe('a table sorted by what its columns mean', () => {
  const column = (header: string, sortBy: unknown) => ({
    header,
    align: { _type: 'Start' as const },
    width: { _type: 'Auto' as const },
    priority: { _type: 'High' as const },
    sortBy,
  });
  const sorted = (sort: { by: unknown; descending: boolean }) =>
    table(null, {
      columns: [
        column('Request', { _type: 'Id' }),
        column('By', null),
        column('Amount', { _type: 'Amount' }),
      ],
      sort,
    });

  it('marks the column whose key the sort names, wherever it sits', () => {
    drawn(sorted({ by: { _type: 'Amount' }, descending: true }));
    const [request, by, amount] = screen.getAllByRole('columnheader');
    expect(amount?.getAttribute('aria-sort')).toBe('descending');
    expect(request?.getAttribute('aria-sort')).toBeNull();
    expect(by?.querySelector('button')).toBeNull();
  });

  it('hands on the key of the head pressed: the sorted one flips, another sorts ascending', () => {
    const { edit } = drawn(sorted({ by: { _type: 'Amount' }, descending: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Amount' }));
    fireEvent.click(screen.getByRole('button', { name: 'Request' }));
    expect(edit.mock.calls).toEqual([
      ['/sort', { by: { _type: 'Amount' }, descending: false }],
      ['/sort', { by: { _type: 'Id' }, descending: false }],
    ]);
  });
});
