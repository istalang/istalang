/**
 * The icon each tone gives what it marks (the kit: "icon comes from tone"): an alert's, a toast's,
 * a field's error. One table, so a tone is marked by one icon wherever it shows.
 */

import { CircleCheck, CircleX, Info, type LucideIcon, TriangleAlert } from 'lucide-react';
import type { ToneName } from './tone.ts';

export const toneIcons: Readonly<Record<ToneName, LucideIcon>> = {
  Neutral: Info,
  Info,
  Success: CircleCheck,
  Warning: TriangleAlert,
  Danger: CircleX,
};
