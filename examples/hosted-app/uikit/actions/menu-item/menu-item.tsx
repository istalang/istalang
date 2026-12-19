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

function MenuItemView({ label, press, icon, danger, disabled, shortcut }: Drawn<typeof menuItem>) {
  return (
    <MenuItem
      className={`flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-row outline-none data-focused:bg-surface-container-low data-disabled:cursor-not-allowed data-disabled:opacity-45 ${danger ? 'text-danger-menu-text' : 'text-ink-1'}`}
      id={useId()}
      isDisabled={disabled}
      onAction={press}
      textValue={label}
    >
      {icon === null ? null : <Icon name={icon._type} />}
      <span className="flex-1">{label}</span>
      {shortcut === null ? null : <Keyboard className="text-ink-3 text-xs">{shortcut}</Keyboard>}
    </MenuItem>
  );
}

export const menuItemUi = uiOf(menuItem, {
  view: (props) => <MenuItemView {...props} />,
  text: ({ label }) => `• ${label}`,
});
