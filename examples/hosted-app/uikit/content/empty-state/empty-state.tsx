/**
 * An empty state's view: its icon on a quiet tile, what is missing, how it gets filled, its action.
 * Its frame takes React nodes, so the platform's own pages draw their empty states through it too.
 */

import type { ReactNode } from 'react';
import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { Icon, type IconName } from '../../values/icon/icon.tsx';
import { emptyState } from './empty-state.schema.ts';

export function EmptyStateFrame({
  title,
  description = null,
  icon,
  action = null,
}: {
  readonly title: string;
  readonly description?: string | null;
  readonly icon: IconName;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-lg bg-surface-container text-ink-2">
        <Icon className="size-6" name={icon} />
      </span>
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-ink-1 text-row">{title}</p>
        {description === null ? null : <p className="text-ink-2 text-sm">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export const emptyStateUi = uiOf(emptyState, {
  view: ({ title, description, icon, action }) => (
    <EmptyStateFrame
      action={elementsOf(action)}
      description={description}
      icon={icon._type}
      title={title}
    />
  ),
  text: ({ title }) => title,
});
