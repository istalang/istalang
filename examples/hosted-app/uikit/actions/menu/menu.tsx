/**
 * A menu's view: its trigger, which opens its items in the kit's overlay, lined up with the
 * trigger's edge. `MenuFrame` is what any part opening a menu from a trigger of its own draws (a
 * table row's actions), so menus open and look one way.
 *
 * - react-aria's menu: arrow keys move, typing finds, Escape closes; the trigger is a react-aria
 *   button below it (the kit's Button), which its press responder opens.
 */

import type { ReactNode } from 'react';
import { Menu, MenuTrigger } from 'react-aria-components';
import type { z } from 'zod';
import { uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { Overlay } from '../../overlays/overlay.tsx';
import type { align as alignSchema } from '../../values/align/align.schema.ts';
import { menu } from './menu.schema.ts';

export function MenuFrame({
  trigger,
  align = 'End',
  items,
}: {
  readonly trigger: ReactNode;
  /** Its trigger's edge it lines up with: Start, else End. */
  readonly align?: z.output<typeof alignSchema>['_type'];
  readonly items: ReactNode;
}) {
  return (
    <MenuTrigger>
      {trigger}
      <Overlay placement={align === 'Start' ? 'bottom start' : 'bottom end'}>
        <Menu className="flex flex-col outline-none">{items}</Menu>
      </Overlay>
    </MenuTrigger>
  );
}

export const menuUi = uiOf(menu, {
  view: ({ trigger, align, items }) => (
    <MenuFrame align={align._type} items={elementsOf(items)} trigger={elementsOf(trigger)} />
  ),
  text: readsAsNothing,
});
