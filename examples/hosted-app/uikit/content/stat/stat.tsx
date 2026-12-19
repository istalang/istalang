/** A stat's view: its value large under its label, a change in green when it's good, help below. */

import { uiOf } from '../../kit/ui.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { stat } from './stat.schema.ts';

export const statUi = uiOf(stat, {
  view: ({ label, value, help, change }) => (
    <div className="flex flex-col">
      <span className="text-badge text-ink-3">{label}</span>
      <span className="font-semibold text-2xl text-ink-1 tabular-nums">
        {value}
        {change === null ? null : (
          <span
            className={`ms-2 text-sm ${toneColours[change.direction._type === change.good._type ? 'Success' : 'Danger'].text}`}
          >
            {change.direction._type === 'Up' ? '↑' : '↓'} {change.value}
          </span>
        )}
      </span>
      {help === null ? null : <span className="text-badge text-ink-3">{help}</span>}
    </div>
  ),
  text: ({ label, value }) => `${label}: ${value}`,
});
