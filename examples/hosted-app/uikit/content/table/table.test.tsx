/**
 * @vitest-environment happy-dom
 *
 * A table's selection, seen through the drawing as a person meets it: a row's box toggles its id in
 * the ids selected, and the selection's actions show only while rows are selected.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

describe('a table with a selection', () => {
  const row = (id: string): Node => ({
    _type: 'TableRow',
    id,
    press: null,
    cells: [button(`open ${id}`)],
  });
  const table = (selected: string[]): Node => ({
    _type: 'Table',
    columns: [
      {
        header: 'Name',
        align: { _type: 'Start' },
        width: { _type: 'Auto' },
        priority: { _type: 'High' },
        sortable: false,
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
  });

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
