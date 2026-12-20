/**
 * The header a titled container draws (Card, Section, Page): its title and description, with its
 * actions at their end; nothing when it has none of them. Each container gives its title as it draws
 * it (a heading of its level, a toggle, a page's back link and status around it).
 *
 * - A dialog (overlays/dialog-frame.tsx) draws its header here too, its close button last.
 * - Its actions are drawn as they are (a card's small things, a section's buttons), unless they are
 *   a Page's (`buttons`): the kit's actions row, folding past 3 into More, and below the title, full
 *   width, when the header's box is compact.
 */

import type { ReactNode } from 'react';
import { ActionsRow } from '../actions/actions-row.tsx';
import type { Child } from '../kit/ui.ts';
import { elementsOf } from './children.ts';

/** What sits at the header's end: its actions, in an actions row when they are a page's buttons. */
function End({
  actions,
  buttons,
}: {
  readonly actions: readonly Child[];
  readonly buttons: boolean;
}) {
  if (buttons) {
    return <ActionsRow buttons={actions} />;
  }
  return actions.length === 0 ? null : <div className="flex gap-2">{elementsOf(actions)}</div>;
}

export function TitledHeader({
  title,
  description,
  actions,
  buttons = false,
  close = null,
}: {
  readonly title: ReactNode | null;
  readonly description: string | null;
  readonly actions: readonly Child[];
  readonly buttons?: boolean;
  /** A dialog's close button, after the actions. */
  readonly close?: ReactNode;
}) {
  if (title === null && description === null && actions.length === 0 && close === null) {
    return null;
  }
  return (
    <header
      className={`flex justify-between gap-2 ${buttons ? 'flex-col @regular:flex-row @regular:items-start' : 'items-start'}`}
    >
      <div className="flex flex-col gap-1">
        {title}
        {description === null ? null : <p className="text-ink-2 text-row">{description}</p>}
      </div>
      <End actions={actions} buttons={buttons} />
      {close}
    </header>
  );
}
