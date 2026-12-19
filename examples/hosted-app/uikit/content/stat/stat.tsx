/** A stat's view: its value large under its label, a change in green when it's good, help below. */

import { uiOf } from '../../kit/ui.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { stat } from './stat.schema.ts';

export const statUi = uiOf(stat, {
  view: ({ label, value, help, change }) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-ink-2 text-row">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-bold font-display text-2xl text-ink-1 tabular-nums leading-[1.1]">
          {value}
        </span>
        {change === null ? null : (
          <span
            className={`font-medium text-sm ${toneColours[change.direction._type === change.good._type ? 'Success' : 'Danger'].text}`}
          >
            {change.direction._type === 'Up' ? '↑' : '↓'} {change.value}
          </span>
        )}
      </span>
      {help === null ? null : <span className="text-control text-ink-2">{help}</span>}
    </div>
  ),
  text: ({ label, value }) => `${label}: ${value}`,
});
