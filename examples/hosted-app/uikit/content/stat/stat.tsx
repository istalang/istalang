/** A stat's view: its figure large, under its label. */

import { uiOf } from '../../kit/ui.ts';
import { stat } from './stat.schema.ts';

export const statUi = uiOf(stat, {
  view: ({ label, value }) => (
    <div className="flex flex-col">
      <span className="text-slate-500 text-xs uppercase">{label}</span>
      <span className="font-semibold text-2xl">{value}</span>
    </div>
  ),
  text: ({ label, value }) => `${label}: ${value}`,
});
