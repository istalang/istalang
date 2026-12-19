/**
 * The header a titled container draws (Card, Section; P3a's Page): its title and description, with
 * its small actions at their end; nothing when it has none of them. Each container gives its title
 * as it draws it (a heading of its level, a toggle).
 */

import type { ReactNode } from 'react';
import type { Child } from '../kit/ui.ts';
import { elementsOf } from './children.ts';

export function TitledHeader({
  title,
  description,
  actions,
}: {
  readonly title: ReactNode | null;
  readonly description: string | null;
  readonly actions: readonly Child[];
}) {
  if (title === null && description === null && actions.length === 0) {
    return null;
  }
  return (
    <header className="flex items-start justify-between gap-2">
      <div className="flex flex-col">
        {title}
        {description === null ? null : <p className="text-slate-500 text-sm">{description}</p>}
      </div>
      {actions.length === 0 ? null : <div className="flex gap-2">{elementsOf(actions)}</div>}
    </header>
  );
}
