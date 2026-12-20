/**
 * A tabs view (react-aria's Tabs): its tabs in a row, scrolling sideways when they don't fit, the
 * selected one marked, each with its count if it has one; under them the panel whose id is the
 * selected tab's value. Selecting a tab hands its value on.
 */

import { Tab, TabList, Tabs } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { isNode } from '../../components.ts';
import { type Child, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import type { ChoiceValue } from '../../values/option/choice-value.ts';
import { OptionLabel } from '../../values/option/option.tsx';
import { sameValue, valueKey, valueOfKey } from '../../values/picked/value-key.ts';
import { tabs } from './tabs.schema.ts';

/** Whether a child is the panel of the tab whose value is `selected`. */
const isPanelOf = ({ node }: Child, selected: ChoiceValue) =>
  isNode(node, 'TabPanel') && sameValue(node.id, selected);

export const tabsUi = uiOf(tabs, {
  view: ({ tabs: all, selected, children }) => (
    <Tabs
      className="flex flex-col gap-4"
      onSelectionChange={(key) =>
        selected.edit(
          valueOfKey(
            all.map((each) => each.value),
            key,
          ),
        )
      }
      selectedKey={valueKey(selected.value)}
    >
      <TabList
        aria-label="Tabs"
        className="flex gap-1 overflow-x-auto border-hairline border-b"
        items={all.map((each) => ({ ...each, id: valueKey(each.value) }))}
      >
        {(each) => (
          <Tab
            className={`-mb-px flex items-center gap-1.5 whitespace-nowrap border-transparent border-b-2 px-3 py-2.5 font-medium text-base text-ink-2 data-selected:border-ink-1 data-selected:font-semibold data-selected:text-ink-1 data-hovered:text-ink-1 ${focusRing} focus-visible:ring-inset`}
            id={each.id}
          >
            <OptionLabel described={false} option={each} />
          </Tab>
        )}
      </TabList>
      {elementsOf(children.filter((child) => isPanelOf(child, selected.value)))}
    </Tabs>
  ),
  text: ({ tabs: all, selected }) =>
    all
      .map(({ value, label, count }) => {
        const counted = count === null ? label : `${label} (${count})`;
        return sameValue(value, selected) ? `[${counted}]` : counted;
      })
      .join(' '),
});
