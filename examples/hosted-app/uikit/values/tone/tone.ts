/**
 * A tone's colours, in the page's tokens (chysta's status roles, styles/tokens.css): its text, its
 * solid fill (dots, bars), its wash behind a chip or a box, and that box's border. One table, so
 * every toned component draws a tone alike. Success, warning and danger take the tokens' status
 * roles whole; info has a fill, a wash and a border there but no text colour, so its text is the
 * primary ink; neutral takes the page's own ink and surface.
 *
 * - **A tone under a state names its token itself** (a field's error border and ring under
 *   `data-invalid:`, a danger button's `hover:`): Tailwind builds only the classes it reads whole
 *   in the source, so a state prefix can't be put before one of this table's classes.
 */

import type { z } from 'zod';
import type { tone } from './tone.schema.ts';

export type ToneName = z.output<typeof tone>['_type'];

interface ToneColours {
  readonly text: string;
  readonly fill: string;
  readonly wash: string;
  readonly border: string;
}

export const toneColours: Readonly<Record<ToneName, ToneColours>> = {
  Neutral: {
    text: 'text-ink-1',
    fill: 'bg-ink-1',
    wash: 'bg-surface-container',
    border: 'border-hairline',
  },
  Info: {
    text: 'text-ink-2',
    fill: 'bg-(--status-info)',
    wash: 'bg-(--info-bg)',
    border: 'border-(--info-border)',
  },
  Success: {
    text: 'text-(--success-text)',
    fill: 'bg-(--success-fill)',
    wash: 'bg-(--success-bg)',
    border: 'border-(--success-border)',
  },
  Warning: {
    text: 'text-(--warning-text)',
    fill: 'bg-(--warning-fill)',
    wash: 'bg-(--warning-bg)',
    border: 'border-(--warning-border)',
  },
  Danger: {
    text: 'text-(--danger-text)',
    fill: 'bg-(--danger-fill)',
    wash: 'bg-(--danger-bg)',
    border: 'border-(--danger-border)',
  },
};
