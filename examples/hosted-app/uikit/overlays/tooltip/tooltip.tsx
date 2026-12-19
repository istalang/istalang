/** A tooltip's view: its hint over the one component it holds (overlays/tooltip-frame.tsx). */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { TooltipFrame } from '../tooltip-frame.tsx';
import { tooltip } from './tooltip.schema.ts';

export const tooltipUi = uiOf(tooltip, {
  view: ({ content, children }) => (
    <TooltipFrame content={content}>
      {/* biome-ignore lint/complexity/noUselessFragments: TooltipFrame takes one element and a nested child may draw several */}
      <>{elementsOf(children)}</>
    </TooltipFrame>
  ),
  text: ({ content }) => `(${content})`,
});
