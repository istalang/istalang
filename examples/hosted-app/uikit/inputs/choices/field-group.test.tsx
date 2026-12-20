/**
 * @vitest-environment happy-dom
 *
 * The grouped inputs as a person meets them (field-group.tsx's users): a radio group hands on the
 * one option picked; a checkbox group every option checked, its columns two only when asked for; a
 * segmented control the segment pressed. Each group is named by its label.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, frame } from '../../drawing.test-kit.tsx';
import { optionOf } from '../../values/option/option.test-kit.ts';

afterEach(cleanup);

const options = ['Low', 'Normal', 'Urgent'].map((label) => optionOf(label.toLowerCase(), label));

describe('a radio group', () => {
  const radios = (value: string | null): Node => ({
    _type: 'RadioGroup',
    ...frame,
    label: 'Priority',
    value,
    options,
    layout: { _type: 'Auto' },
  });

  it('hands on the option picked, named by its label', () => {
    const { edit } = drawn(radios(null));
    expect(screen.getByRole('group', { name: 'Priority' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Urgent' }));
    expect(edit.mock.calls).toEqual([['/value', 'urgent']]);
  });

  it('shows the option its value holds as picked', () => {
    drawn(radios('normal'));
    expect((screen.getByRole('radio', { name: 'Normal' }) as HTMLInputElement).checked).toBe(true);
  });
});

describe('a checkbox group', () => {
  const boxes = (value: string[], columns = 1n): Node => ({
    _type: 'CheckboxGroup',
    ...frame,
    label: 'Notify',
    value,
    options,
    columns,
  });

  it('hands on every option checked', () => {
    const { edit } = drawn(boxes(['low']));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Urgent' }));
    expect(edit.mock.calls).toEqual([['/value', ['low', 'urgent']]]);
  });

  it('sets two columns from a regular box up only when asked for', () => {
    const { container } = drawn(boxes([], 2n));
    expect(container.innerHTML).toContain('@regular:grid-cols-2');
    cleanup();
    expect(drawn(boxes([])).container.innerHTML).not.toContain('grid-cols-2');
  });
});

describe('a segmented control', () => {
  it('hands on the segment pressed, its label naming it', () => {
    const { edit } = drawn({
      _type: 'SegmentedControl',
      label: 'Period',
      value: 'low',
      options,
      showLabel: false,
      disabled: false,
    });
    expect(screen.getByRole('radiogroup', { name: 'Period' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Normal' }));
    expect(edit.mock.calls).toEqual([['/value', 'normal']]);
  });
});
