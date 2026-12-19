/**
 * A tone's colours, in the page's tokens (chysta's status roles, styles/tokens.css): its text, its
 * solid fill (dots, bars), its wash behind a chip or a box, and that box's border. One table, so
 * every toned component draws a tone alike; neutral and info take the page's own inks and surfaces,
 * since the tokens give status roles to success, warning and danger only.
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
