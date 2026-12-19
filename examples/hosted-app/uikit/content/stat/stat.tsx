/** A stat's view: its value large under its label, a change in green when it's good, help below. */

import { uiOf } from '../../kit/ui.ts';
import { stat } from './stat.schema.ts';

export const statUi = uiOf(stat, {
  view: ({ label, value, help, change }) => (
    <div className="flex flex-col">
      <span className="text-slate-500 text-xs">{label}</span>
      <span className="font-semibold text-2xl">
        {value}
        {change === null ? null : (
          <span
            className={`ms-2 text-sm ${change.direction._type === change.good._type ? 'text-emerald-700' : 'text-rose-700'}`}
          >
            {change.direction._type === 'Up' ? '↑' : '↓'} {change.value}
          </span>
        )}
      </span>
      {help === null ? null : <span className="text-slate-500 text-xs">{help}</span>}
    </div>
  ),
  text: ({ label, value }) => `${label}: ${value}`,
});
