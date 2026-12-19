/**
 * An alert's view: a box in its tone's wash and border, the tone's icon, its title in the tone over
 * its text in the ink, its action at the end (below the text when compact), a close button at its
 * top end when it can be dismissed.
 *
 * - **Its text is the alert's size** (13.5, under a 14 title), whatever size a Text in it was given:
 *   the body of an alert reads as one block, as the design draws it.
 */

import { CloseButton } from '../../actions/glyph-buttons.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { toneIcons } from '../../values/tone/tone-icons.ts';
import { alert } from './alert.schema.ts';

export const alertUi = uiOf(alert, {
  view: ({ title, tone, action, dismiss, children }) => {
    const colours = toneColours[tone._type];
    const ToneIcon = toneIcons[tone._type];
    return (
      <div className={SIZE_CLASS}>
        <div
          className={`flex items-start gap-3 rounded-lg border px-4 py-3.5 ${colours.wash} ${colours.border}`}
          role={tone._type === 'Danger' || tone._type === 'Warning' ? 'alert' : 'status'}
        >
          <ToneIcon aria-hidden="true" className={`mt-0.5 size-4.5 shrink-0 ${colours.text}`} />
          <div className="flex min-w-0 flex-1 flex-col gap-3 @regular:flex-row @regular:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-1 text-ink-1 [&_p]:text-row!">
              <span className={`font-semibold text-base ${colours.text}`}>{title}</span>
              {elementsOf(children)}
            </div>
            {action.length === 0 ? null : <div className="flex gap-2">{elementsOf(action)}</div>}
          </div>
          {dismiss === null ? null : (
            <div className="-my-1 -me-1.5">
              <CloseButton label="Dismiss" press={dismiss} />
            </div>
          )}
        </div>
      </div>
    );
  },
  text: ({ title }) => `! ${title}`,
});
