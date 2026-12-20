/**
 * @vitest-environment happy-dom
 *
 * Choice inputs over a value that is not text (an enum's variant crosses as `{_type: 'Reject'}`):
 * every input hands on the option's own value, never its key or label; what is picked or selected is
 * found by the value's JSON, so a value drawn again as a new object still shows as chosen; a tab's
 * panel follows its value; and a multi-pick toggles and removes by that identity too. This is the
 * regression net for debts.md D2, apart from the showcase pages that use it.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, frame, textNode } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';
import { optionOf } from '../../values/option/option.test-kit.ts';

afterEach(cleanup);

const DECISION = /Decision/u;

const approve = { _type: 'Approve' };
const sendBack = { _type: 'SendBack' };
const reject = { _type: 'Reject' };

const options = [
  { ...optionOf('', 'Approve'), value: approve },
  { ...optionOf('', 'Send back'), value: sendBack },
  { ...optionOf('', 'Reject'), value: reject },
];

/** The value `variant` is, as a fresh object: drawn again, never the same reference. */
const variant = (name: string) => ({ _type: name });

describe('a radio group of variants', () => {
  const radios = (value: unknown): Node => ({
    _type: 'RadioGroup',
    ...frame,
    label: 'Decision',
    value,
    options,
    layout: { _type: 'Auto' },
  });

  it('hands on the variant itself', () => {
    const { edit } = drawn(radios(null));
    fireEvent.click(screen.getByRole('radio', { name: 'Send back' }));
    expect(edit.mock.calls).toEqual([['/value', sendBack]]);
  });

  it('shows checked the option equal to its value, not the same object', () => {
    drawn(radios(variant('Reject')));
    expect((screen.getByRole('radio', { name: 'Reject' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: 'Approve' }) as HTMLInputElement).checked).toBe(
      false,
    );
  });
});

describe('a checkbox group of variants', () => {
  const boxes = (value: unknown[]): Node => ({
    _type: 'CheckboxGroup',
    ...frame,
    label: 'Notify',
    value,
    options,
    columns: 1n,
  });

  it('adds a variant checked to those held, in order', () => {
    const { edit } = drawn(boxes([variant('Approve')]));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reject' }));
    expect(edit.mock.calls).toEqual([['/value', [approve, reject]]]);
  });

  it('removes the held variant equal to the one unchecked', () => {
    const { edit } = drawn(boxes([variant('Approve'), variant('Reject')]));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Approve' }));
    expect(edit.mock.calls).toEqual([['/value', [reject]]]);
  });
});

describe('a segmented control of variants', () => {
  it('hands on the variant of the segment pressed', () => {
    const { edit } = drawn({
      _type: 'SegmentedControl',
      label: 'Decision',
      value: variant('Approve'),
      options,
      showLabel: false,
      disabled: false,
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Reject' }));
    expect(edit.mock.calls).toEqual([['/value', reject]]);
  });
});

describe('tabs of variants', () => {
  const panel = (id: unknown, shown: string): Node => ({
    _type: 'TabPanel',
    id,
    children: [textNode(shown)],
  });

  const tabs = (selected: unknown): Node => ({
    _type: 'Tabs',
    tabs: options,
    selected,
    children: [
      panel(variant('Approve'), 'Approving'),
      panel(variant('SendBack'), 'Sending back'),
      panel(variant('Reject'), 'Rejecting'),
    ],
  });

  it("shows the panel of the tab whose variant is selected, and marks the tab in the drawing's text", () => {
    drawn(tabs(variant('SendBack')));
    expect(screen.getByText('Sending back')).toBeTruthy();
    expect(screen.queryByText('Approving')).toBeNull();
    expect(textOf(tabs(variant('SendBack')))).toContain('[Send back]');
  });

  it('hands on the variant of the tab selected', () => {
    const { edit } = drawn(tabs(approve));
    fireEvent.click(screen.getByRole('tab', { name: 'Reject' }));
    expect(edit.mock.calls).toEqual([['/selected', reject]]);
  });
});

describe('selects of variants', () => {
  const list = {
    options,
    groups: [],
    searchable: null,
    search: null,
    creatable: false,
    placeholder: 'Choose…',
    loading: false,
  };

  it('a single select hands on the variant picked and shows the one it holds by its label', () => {
    const select = (value: unknown): Node => ({
      _type: 'SingleSelect',
      ...frame,
      label: 'Decision',
      value,
      ...list,
    });
    const { edit } = drawn(select(variant('Approve')));
    expect(screen.getByRole('button', { name: DECISION }).textContent).toContain('Approve');
    fireEvent.click(screen.getByRole('button', { name: DECISION }));
    fireEvent.click(screen.getByRole('option', { name: 'Send back' }));
    expect(edit.mock.calls).toEqual([['/value', sendBack]]);
  });

  it('a multi-select adds the variant picked, and removes one by its tag', () => {
    const select = (value: unknown[]): Node => ({
      _type: 'MultiSelect',
      ...frame,
      label: 'Decision',
      value,
      ...list,
    });
    const added = drawn(select([variant('Approve')]));
    fireEvent.click(screen.getByRole('button', { name: DECISION }));
    fireEvent.click(screen.getByRole('option', { name: 'Reject' }));
    expect(added.edit.mock.calls).toEqual([['/value', [approve, reject]]]);
    cleanup();

    const removed = drawn(select([variant('Approve'), variant('Reject')]));
    const [first] = screen
      .getAllByRole('button')
      .filter((each) => each.getAttribute('slot') === 'remove');
    fireEvent.click(first as HTMLElement);
    expect(removed.edit.mock.calls).toEqual([['/value', [reject]]]);
  });
});
