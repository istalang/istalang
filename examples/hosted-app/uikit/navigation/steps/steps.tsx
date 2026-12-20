/**
 * A steps view: from a regular width, every step in a row, a done one checked, the current one
 * outlined (red when failed), upcoming ones quiet, each joined to the next by a line (full after a
 * done step, light after the others), labels only; compact, the current step's name and "Step 3 of
 * 4" on one line over a bar, red when failed. A finished step is a button back to it only when the
 * view lets steps be revisited.
 */

import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { Track, WHOLE } from '../../feedback/track.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { OptionLabel } from '../../values/option/option.tsx';
import { sameValue, valueKey } from '../../values/picked/value-key.ts';
import { toneColours } from '../../values/tone/tone.ts';
import { steps } from './steps.schema.ts';

type StepState = 'done' | 'current' | 'failed' | 'upcoming';

/** Each step state's mark and label colours, and the line after it. */
const looks: Readonly<
  Record<StepState, { readonly mark: string; readonly label: string; readonly line: string }>
> = {
  done: { mark: 'bg-ink-1 text-canvas', label: 'text-ink-1', line: 'bg-ink-1' },
  current: {
    mark: 'border-2 border-ink-1 text-ink-1',
    label: 'font-semibold text-ink-1',
    line: 'bg-hairline-strong',
  },
  failed: {
    mark: `border-2 ${toneColours.Danger.border} ${toneColours.Danger.text}`,
    label: `font-semibold ${toneColours.Danger.text}`,
    line: 'bg-hairline-strong',
  },
  upcoming: {
    mark: 'border border-hairline-strong text-ink-2',
    label: 'text-ink-2',
    line: 'bg-hairline',
  },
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
    const at = all.findIndex((each) => sameValue(each.value, current));
    const shown = all[at];
    const step = (index: number, value: unknown, content: ReactNode) =>
      revisit !== null && index < at ? (
        <Button
          className={`flex shrink-0 items-center gap-2 rounded-(--radius) text-start ${focusRing}`}
          onPress={() => revisit.edit(value)}
        >
          {content}
        </Button>
      ) : (
        <div className="flex shrink-0 items-center gap-2">{content}</div>
      );
    const shownLook = looks[stateOf(at, at, failed)];
    return (
      <nav aria-label="Steps" className={SIZE_CLASS}>
        <div className="flex flex-col gap-2 @regular:hidden">
          <p className="flex items-baseline justify-between gap-3 text-sm">
            <span className={shownLook.label}>{shown?.label}</span>
            <span className="text-ink-2 tabular-nums">{`Step ${at + 1} of ${all.length}`}</span>
          </p>
          <Track
            fill={failed ? toneColours.Danger.fill : 'bg-ink-1'}
            percent={((at + 1) / Math.max(all.length, 1)) * WHOLE}
          />
        </div>
        <ol className="hidden items-center gap-2.5 @regular:flex">
          {all.map((each, index) => {
            const state = stateOf(index, at, failed);
            const look = looks[state];
            return (
              <li
                aria-current={state === 'current' || state === 'failed' ? 'step' : undefined}
                className="flex items-center gap-2.5 [&:not(:first-child)]:flex-1"
                key={valueKey(each.value)}
              >
                {index === 0 ? null : (
                  <span
                    aria-hidden="true"
                    className={`h-px min-w-4 flex-1 ${looks[stateOf(index - 1, at, failed)].line}`}
                  />
                )}
                {step(
                  index,
                  each.value,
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
                    <span className="text-sm">
                      <OptionLabel described={false} labelClass={look.label} option={each} />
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
  text: ({ steps: all, current }) => {
    const at = all.findIndex((each) => sameValue(each.value, current));
    return `Step ${at + 1} of ${all.length}: ${all[at]?.label ?? ''}`;
  },
});
