/** A tooltip's view: its hint over the one component it holds (overlays/tooltip-frame.tsx). */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { TooltipFrame } from '../tooltip-frame.tsx';
import { tooltip } from './tooltip.schema.ts';

export const tooltipUi = uiOf(tooltip, {
  view: ({ content, children }) => (
    <TooltipFrame content={content}>
      <span className="contents">{elementsOf(children)}</span>
    </TooltipFrame>
  ),
  text: ({ content }) => `(${content})`,
});
