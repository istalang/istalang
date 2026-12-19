/** An empty state's view: its icon on a quiet tile, what is missing, how it gets filled, its action. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Icon } from '../../values/icon/icon.tsx';
import { emptyState } from './empty-state.schema.ts';

export const emptyStateUi = uiOf(emptyState, {
  view: ({ title, description, icon, action }) => (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-lg bg-surface-container text-ink-2">
        <Icon className="size-6" name={icon._type} />
      </span>
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-ink-1 text-row">{title}</p>
        {description === null ? null : <p className="text-ink-2 text-sm">{description}</p>}
      </div>
      {elementsOf(action)}
    </div>
  ),
  text: ({ title }) => title,
});
