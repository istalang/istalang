/**
 * @vitest-environment happy-dom
 *
 * Tabs: the selected tab's panel alone shows, selecting another hands on its value, and a tab's
 * count shows after its label.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { drawn, textNode } from '../../drawing.test-kit.tsx';
import { textOf } from '../../drawing.tsx';
import { optionOf } from '../../values/option/option.test-kit.ts';

afterEach(cleanup);

const panel = (id: string, shown: string): Node => ({
  _type: 'TabPanel',
  id,
  children: [textNode(shown)],
});

const tabs: Node = {
  _type: 'Tabs',
  tabs: [optionOf('details', 'Details'), { ...optionOf('history', 'History'), count: 3n }],
  selected: 'details',
  children: [panel('details', 'The request'), panel('history', 'Who did what')],
};

describe('tabs', () => {
  it("shows the selected tab's panel alone", () => {
    drawn(tabs);
    expect(screen.getByText('The request')).toBeTruthy();
    expect(screen.queryByText('Who did what')).toBeNull();
    expect(textOf(tabs)).toContain('[Details] History (3)');
  });

  it('hands on the value of a tab selected', () => {
    const { edit } = drawn(tabs);
    fireEvent.click(screen.getByRole('tab', { name: 'History 3' }));
    expect(edit.mock.calls).toEqual([['/selected', 'history']]);
  });
});
