/**
 * A list item's view: what leads it (its Avatar, else its icon on a quiet tile), its title and the
 * line under it, what trails it, and a chevron when pressing it opens something; compact, the
 * trailing part wraps under the title, lined up with it (a grid: lead, then title and trailing).
 *
 * - **A pressable item is pressed anywhere on it** through its title's button stretched over the
 *   whole item, so its trailing buttons stay buttons of their own (never a button in a button).
 */

import { ChevronRight } from 'lucide-react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { listItem } from './list-item.schema.ts';

/** What leads an item; beside both its rows when its trailing part wraps under its title. */
function Leading({
  leading,
  icon,
  wraps,
}: Pick<Drawn<typeof listItem>, 'leading' | 'icon'> & { readonly wraps: boolean }) {
  const beside = `me-3 shrink-0 ${wraps ? '@max-regular:row-span-2 @max-regular:self-start' : ''}`;
  if (leading.length > 0) {
    return <span className={`flex ${beside}`}>{elementsOf(leading)}</span>;
  }
  if (icon === null) {
    return null;
  }
  return (
    <span
      className={`flex size-8 items-center ${beside} justify-center rounded-md bg-surface-container text-ink-2`}
    >
      <Icon className="size-4" name={icon._type} />
    </span>
  );
}

function ListItemView({
  title,
  description,
  icon,
  press,
  leading,
  trailing,
}: Drawn<typeof listItem>) {
  return (
    <li
      className={`relative grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-y-1.5 px-3.5 py-3 ${press === null ? '' : '[@media(hover:hover)]:hover:bg-panel'}`}
    >
      <Leading icon={icon} leading={leading} wraps={trailing.length > 0} />
      <div className="col-start-2 flex min-w-0 flex-col gap-0.5 @max-regular:col-span-2">
        {press === null ? (
          <span className="font-medium text-base text-ink-1">{title}</span>
        ) : (
          <Button
            className={`text-start font-medium text-base text-ink-1 after:absolute after:inset-0 ${focusRing}`}
            onPress={press}
          >
            {title}
          </Button>
        )}
        {description === null ? null : <span className="text-ink-2 text-row">{description}</span>}
      </div>
      {trailing.length === 0 ? null : (
        <span className="relative col-start-3 ms-3 flex items-center gap-2 @max-regular:col-start-2 @max-regular:ms-0">
          {elementsOf(trailing)}
        </span>
      )}
      {press === null ? null : (
        <ChevronRight
          aria-hidden="true"
          className="col-start-4 row-start-1 ms-3 size-4 text-ink-2 rtl:-scale-x-100"
        />
      )}
    </li>
  );
}

export const listItemUi = uiOf(listItem, {
  view: (props) => <ListItemView {...props} />,
  text: ({ title }) => title,
});
