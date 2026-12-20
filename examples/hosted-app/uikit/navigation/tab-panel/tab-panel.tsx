/** A tab's panel: its children stacked; its tabs show only the selected one. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { choiceKey } from '../../values/option/choice-value.ts';
import { tabPanel } from './tab-panel.schema.ts';

export const tabPanelUi = uiOf(tabPanel, {
  view: ({ id, children }) => (
    <div className="flex flex-col gap-4" data-tab={choiceKey(id)} role="tabpanel">
      {elementsOf(children)}
    </div>
  ),
  text: readsAsNothing,
});
