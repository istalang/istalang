/**
 * @vitest-environment happy-dom
 *
 * A menu as a person meets it: its trigger, a button with no action of its own, opens it; an item
 * pressed hands on its press at its path (in a group as directly) and closes the menu.
 */

import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Node } from '../../components.ts';
import { button, drawn, menuItem } from '../../drawing.test-kit.tsx';

afterEach(cleanup);

const menu: Node = {
  _type: 'Menu',
  trigger: [button('Options', { press: null })],
  align: { _type: 'End' },
  items: [
    menuItem('Rename'),
    { _type: 'MenuGroup', title: 'Move to', items: [menuItem('Archive')] },
  ],
};

describe('a menu', () => {
  it('opens from its trigger, which hands on no press of its own', () => {
    const { press } = drawn(menu);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(press).not.toHaveBeenCalled();
  });

  it('hands on an item pressed at its path, a grouped one too, and closes', () => {
    const { press } = drawn(menu);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(press.mock.calls).toEqual([['/items/1/items/0/press']]);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
