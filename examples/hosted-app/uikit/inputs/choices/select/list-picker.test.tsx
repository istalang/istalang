/**
 * @vitest-environment happy-dom
 *
 * A select and a multi-select as a person meets them: picking hands on the value the field binds
 * (one, or every one picked); a searchable list sends what is typed to its view when `search` is
 * bound, and shows the options the view gives back; typing matches case- and accent-blind; a
 * creatable one offers `Add "…"`; a
 * multi-select's tags remove their value.
 */

import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../../components.ts';
import { drawn, frame } from '../../../drawing.test-kit.tsx';
import { optionOf } from '../../../values/option/option.test-kit.ts';

afterEach(cleanup);

const VENDOR = /Vendor/u;
const TAGS = /Tags/u;

const option = (value: string) => optionOf(value, value.toUpperCase());

const list = {
  options: [option('a'), option('b')],
  groups: [{ group: 'More', options: [option('c')] }],
  searchable: null,
  search: null,
  creatable: false,
  placeholder: 'Choose…',
  loading: false,
};

const single = (over: Partial<Extract<Node, { _type: 'SingleSelect' }>> = {}): Node => ({
  _type: 'SingleSelect',
  ...frame,
  label: 'Vendor',
  value: null,
  ...list,
  ...over,
});

/** Types `text` into the list's search box, focused first as a person's typing is. */
const typeIn = (text: string) => {
  const input = screen.getByRole('combobox');
  act(() => input.focus());
  fireEvent.change(input, { target: { value: text } });
};

const multiple = (over: Partial<Extract<Node, { _type: 'MultiSelect' }>> = {}): Node => ({
  _type: 'MultiSelect',
  ...frame,
  label: 'Tags',
  value: [],
  ...list,
  ...over,
});

describe('a single select', () => {
  it('hands on the value picked, grouped options among them', () => {
    const { edit } = drawn(single());
    fireEvent.click(screen.getByRole('button', { name: VENDOR }));
    fireEvent.click(screen.getByRole('option', { name: 'C' }));
    expect(edit.mock.calls).toEqual([['/value', 'c']]);
  });

  it('shows the picked value by its label', () => {
    drawn(single({ value: 'b' }));
    expect(screen.getByRole('button', { name: VENDOR }).textContent).toContain('B');
  });

  it('sends what is typed to its view, and shows the options it gives', () => {
    const { edit } = drawn(single({ search: '', options: [option('zed')], groups: [] }));
    typeIn('ze');
    expect(edit.mock.calls).toContainEqual(['/search', 'ze']);
    expect(screen.getByRole('option', { name: 'ZED' })).toBeTruthy();
  });

  it('offers what is typed as a value of its own when creatable', () => {
    const { edit } = drawn(single({ searchable: true, creatable: true }));
    typeIn('new');
    fireEvent.click(screen.getByRole('option', { name: 'Add "new"' }));
    expect(edit.mock.calls).toEqual([['/value', 'new']]);
  });

  it('lists, marks and takes on Enter an option matching what is typed but for case and accents', () => {
    const cafe = { ...option('cafe'), label: 'Café' };
    const { edit } = drawn(single({ options: [cafe], groups: [], creatable: true }));
    typeIn('CAFE');
    expect(screen.getByRole('option', { name: 'Café' }).querySelector('b')?.textContent).toBe(
      'Café',
    );
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(edit.mock.calls).toEqual([['/value', 'cafe']]);
  });

  it('offers to create what is typed on a short list left to its default search', () => {
    // 3 options: under the 8 past which a list is searchable unless told, yet creatable asks for typing.
    const { edit } = drawn(single({ creatable: true }));
    typeIn('new');
    fireEvent.click(screen.getByRole('option', { name: 'Add "new"' }));
    expect(edit.mock.calls).toEqual([['/value', 'new']]);
  });

  it('is disabled as its field is', () => {
    drawn(single({ disabled: true }));
    expect(screen.getByRole('button', { name: VENDOR }).hasAttribute('disabled')).toBe(true);
  });

  it('shows the label of what its view picks now, whatever was picked before', () => {
    const { redraw } = drawn(single({ searchable: true, value: 'a' }));
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('A');
    redraw(single({ searchable: true, value: 'b' }));
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('B');
  });
});

describe('a multi select', () => {
  it('adds a created value to those picked when searchable and creatable', () => {
    const { edit } = drawn(multiple({ value: ['a'], searchable: true, creatable: true }));
    typeIn('new');
    fireEvent.click(screen.getByRole('option', { name: 'Add "new"' }));
    expect(edit.mock.calls).toEqual([['/value', ['a', 'new']]]);
  });

  it('adds the first match of what is typed on Enter, as pressing it would', () => {
    const { edit } = drawn(multiple({ value: ['a'], searchable: true }));
    typeIn('c');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(edit.mock.calls).toEqual([['/value', ['a', 'c']]]);
  });

  it('hands on every value picked', () => {
    const { edit } = drawn(multiple({ value: ['a'] }));
    fireEvent.click(screen.getByRole('button', { name: TAGS }));
    fireEvent.click(screen.getByRole('option', { name: 'B' }));
    expect(edit.mock.calls).toEqual([['/value', ['a', 'b']]]);
  });

  it('removes a value by its tag', () => {
    const { edit } = drawn(multiple({ value: ['a', 'b'] }));
    const [first] = screen
      .getAllByRole('button')
      .filter((each) => each.getAttribute('slot') === 'remove');
    fireEvent.click(first as HTMLElement);
    expect(edit.mock.calls).toEqual([['/value', ['b']]]);
  });
});
