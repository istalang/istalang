/**
 * A separator's view: a hairline, across its box or (`Vertical`) up a Row, with its label centred on
 * it. It is react-aria's separator, so it is announced as one.
 */

import { Separator } from 'react-aria-components';
import { uiOf } from '../../kit/ui.ts';
import { separator } from './separator.schema.ts';

const line = 'border-hairline';

export const separatorUi = uiOf(separator, {
  view: ({ label, orientation }) => {
    if (orientation._type === 'Vertical') {
      return <Separator className={`self-stretch border-s ${line}`} orientation="vertical" />;
    }
    if (label === null) {
      return <Separator className={`w-full border-t ${line}`} />;
    }
    return (
      <div className="flex items-center gap-3 text-ink-3 text-sm">
        <Separator className={`flex-1 border-t ${line}`} />
        {label}
        <Separator className={`flex-1 border-t ${line}`} />
      </div>
    );
  },
  text: ({ label }) => (label === null ? '' : `— ${label} —`),
});
