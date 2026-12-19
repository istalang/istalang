/**
 * A steps view: from a regular width, every step in a row, a done one checked, the current one
 * outlined (red when failed), upcoming ones quiet; compact, the current step's name, "Step 3 of 4"
 * and a bar. A finished step is a button back to it only when the view lets steps be revisited.
 */

import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { Track, WHOLE } from '../../feedback/progress/progress.tsx';
import { SIZE_CLASS } from '../../kit/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { steps } from './steps.schema.ts';

type StepState = 'done' | 'current' | 'failed' | 'upcoming';

/** Each step state's mark and label colours. */
const looks: Readonly<Record<StepState, { readonly mark: string; readonly label: string }>> = {
  done: { mark: 'bg-ink-1 text-canvas', label: 'text-ink-1' },
  current: { mark: 'border-2 border-ink-1 text-ink-1', label: 'font-semibold text-ink-1' },
  failed: {
    mark: `border-2 ${toneColours.Danger.border} ${toneColours.Danger.text}`,
    label: `font-semibold ${toneColours.Danger.text}`,
  },
  upcoming: { mark: 'border border-hairline-strong text-ink-3', label: 'text-ink-3' },
};

function stateOf(index: number, current: number, failed: boolean): StepState {
  if (index < current) {
    return 'done';
  }
  if (index > current) {
    return 'upcoming';
  }
  return failed ? 'failed' : 'current';
}

export const stepsUi = uiOf(steps, {
  view: ({ steps: all, current, failed, revisit }) => {
    const at = Number(current.value);
    const shown = all[at];
    const step = (index: number, content: ReactNode) =>
      revisit && index < at ? (
        <Button
          className={`flex items-start gap-2 rounded-(--radius) text-start ${focusRing}`}
          onPress={() => current.edit(BigInt(index))}
        >
          {content}
        </Button>
      ) : (
        <div className="flex items-start gap-2">{content}</div>
      );
    return (
      <nav aria-label="Steps" className={SIZE_CLASS}>
        <div className="flex flex-col gap-1.5 @regular:hidden">
          <p className="font-semibold text-ink-1 text-sm">{shown?.label}</p>
          <p className="text-ink-2 text-sm tabular-nums">{`Step ${at + 1} of ${all.length}`}</p>
          <Track fill="bg-ink-1" percent={((at + 1) / Math.max(all.length, 1)) * WHOLE} />
        </div>
        <ol className="hidden gap-4 @regular:flex">
          {all.map((each, index) => {
            const state = stateOf(index, at, failed);
            const look = looks[state];
            return (
              <li
                aria-current={state === 'current' || state === 'failed' ? 'step' : undefined}
                className="flex flex-1 flex-col gap-1"
                key={each.value}
              >
                {step(
                  index,
                  <>
                    <span
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums ${look.mark}`}
                    >
                      {state === 'done' ? (
                        <Check aria-hidden="true" className="size-3.5" />
                      ) : (
                        String(index + 1)
                      )}
                    </span>
                    <span className="flex flex-col">
                      <span className={`text-sm ${look.label}`}>{each.label}</span>
                      {each.description === null ? null : (
                        <span className="text-ink-3 text-xs">{each.description}</span>
                      )}
                    </span>
                  </>,
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    );
  },
  text: ({ steps: all, current }) =>
    `Step ${Number(current) + 1} of ${all.length}: ${all[Number(current)]?.label ?? ''}`,
});
