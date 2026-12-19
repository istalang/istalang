/**
 * The kit's one bar (Progress, Steps' compact bar): a thin track filled to a percentage, in a fill
 * its user gives; how far it is filled is a value per drawing, so its width is a style attribute.
 */

import { clamp } from '../values/clamp.ts';

/** A whole bar, in percent. */
export const WHOLE = 100;

/** A thin bar filled to `percent` (clamped to 0–100) in `fill`, or pulsing at a third when unknown. */
export function Track({
  percent,
  fill,
}: {
  readonly percent: number | null;
  readonly fill: string;
}) {
  const filled = percent === null ? null : clamp(percent, 0, WHOLE);
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-container">
      <div
        className={`h-full rounded-full ${fill} ${filled === null ? 'w-1/3 animate-pulse' : ''}`}
        style={filled === null ? undefined : { width: `${filled}%` }}
      />
    </div>
  );
}
