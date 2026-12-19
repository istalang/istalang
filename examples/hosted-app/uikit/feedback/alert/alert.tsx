/**
 * An alert's view: a box in its tone's wash and border, the tone's icon, its title and text, its
 * action at the end (below the text when compact), a close button when it can be dismissed.
 */

import { CircleCheck, CircleX, Info, type LucideIcon, TriangleAlert, X } from 'lucide-react';
import { Button } from 'react-aria-components';
import { iconButtonClass } from '../../actions/button/button.tsx';
import { SIZE_CLASS } from '../../kit/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { type ToneName, toneColours } from '../../values/tone/tone.ts';
import { alert } from './alert.schema.ts';

/** The icon each tone gives an alert (the kit: "icon comes from tone"). */
const icons: Readonly<Record<ToneName, LucideIcon>> = {
  Neutral: Info,
  Info,
  Success: CircleCheck,
  Warning: TriangleAlert,
  Danger: CircleX,
};

export const alertUi = uiOf(alert, {
  view: ({ title, tone, action, dismiss, children }) => {
    const colours = toneColours[tone._type];
    const ToneIcon = icons[tone._type];
    return (
      <div className={SIZE_CLASS}>
        <div
          className={`flex flex-col gap-3 rounded-lg border p-4 @regular:flex-row @regular:items-start ${colours.wash} ${colours.border}`}
          role={tone._type === 'Danger' || tone._type === 'Warning' ? 'alert' : 'status'}
        >
          <div className="flex flex-1 items-start gap-3">
            <ToneIcon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${colours.text}`} />
            <div className={`flex flex-col gap-1 text-sm ${colours.text}`}>
              <p className="font-semibold">{title}</p>
              {elementsOf(children)}
            </div>
          </div>
          {action.length === 0 ? null : (
            <div className="flex gap-2 ps-8 @regular:ps-0">{elementsOf(action)}</div>
          )}
          {dismiss === null ? null : (
            <Button
              aria-label="Dismiss"
              className={`${iconButtonClass('Ghost', 'Sm')} self-start`}
              onPress={dismiss}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          )}
        </div>
      </div>
    );
  },
  text: ({ title }) => `! ${title}`,
});
