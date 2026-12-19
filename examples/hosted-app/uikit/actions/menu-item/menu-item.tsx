/**
 * A menu item's view: its icon, its label, its shortcut at the end; a danger one in chysta's
 * `danger-menu-text`, the role it gives a destructive item on a menu's surface (a tone's text is
 * for text on a wash). Its id is its own (`useId`), since a drawing's nodes have no key of their own and react-aria
 * keys its items.
 */

import { useId } from 'react';
import { Keyboard, MenuItem } from 'react-aria-components';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { menuItem } from './menu-item.schema.ts';

/** A menu item's look, a danger one in the danger role: every item of a kit menu (a compact
 * table's sort too). */
export const menuItemClass = (danger: boolean) =>
  `flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-row outline-none data-focused:bg-surface-container data-disabled:cursor-not-allowed data-disabled:opacity-45 ${danger ? 'text-danger-menu-text' : 'text-ink-1'}`;

function MenuItemView({ label, press, icon, danger, disabled, shortcut }: Drawn<typeof menuItem>) {
  return (
    <MenuItem
      className={menuItemClass(danger)}
      id={useId()}
      isDisabled={disabled}
      onAction={press}
      textValue={label}
    >
      {icon === null ? null : <Icon name={icon._type} />}
      <span className="flex-1">{label}</span>
      {shortcut === null ? null : (
        <Keyboard className="font-mono text-caption text-ink-2">{shortcut}</Keyboard>
      )}
    </MenuItem>
  );
}

export const menuItemUi = uiOf(menuItem, {
  view: (props) => <MenuItemView {...props} />,
  text: ({ label }) => `• ${label}`,
});
