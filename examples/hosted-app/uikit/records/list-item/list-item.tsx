/**
 * A list item's view: what leads it (its Avatar, else its icon on a quiet tile), its title and the
 * line under it, what trails it; compact, the trailing part wraps under the title.
 *
 * - **A pressable item is pressed anywhere on it** through its title's button stretched over the
 *   whole item, so its trailing buttons stay buttons of their own (never a button in a button).
 */

import { Button } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { listItem } from './list-item.schema.ts';

function Leading({ leading, icon }: Pick<Drawn<typeof listItem>, 'leading' | 'icon'>) {
  if (leading.length > 0) {
    return <span className="shrink-0">{elementsOf(leading)}</span>;
  }
  if (icon === null) {
    return null;
  }
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-container text-ink-2">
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
      className={`relative flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 ${press === null ? '' : '[@media(hover:hover)]:hover:bg-surface-container-low'}`}
    >
      <Leading icon={icon} leading={leading} />
      <div className="flex min-w-0 flex-1 flex-col">
        {press === null ? (
          <span className="font-medium text-ink-1 text-row">{title}</span>
        ) : (
          <Button
            className={`text-start font-medium text-ink-1 text-row after:absolute after:inset-0 ${focusRing}`}
            onPress={press}
          >
            {title}
          </Button>
        )}
        {description === null ? null : <span className="text-ink-2 text-sm">{description}</span>}
      </div>
      {trailing.length === 0 ? null : (
        <span className="relative flex items-center gap-2 @max-regular:w-full">
          {elementsOf(trailing)}
        </span>
      )}
    </li>
  );
}

export const listItemUi = uiOf(listItem, {
  view: (props) => <ListItemView {...props} />,
  text: ({ title }) => title,
});
