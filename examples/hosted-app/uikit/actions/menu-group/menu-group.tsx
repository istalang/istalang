/** A menu group's view: its items under its title, a line above it but at the menu's top. */

import { useId } from 'react';
import { Header, MenuSection } from 'react-aria-components';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { menuGroup } from './menu-group.schema.ts';

/** A titled group's title in a floating list (a menu's, a select's): mono capitals, small. */
export const groupTitleClass =
  'px-2.5 pt-1.5 pb-1 font-medium font-mono text-ink-2 text-micro uppercase tracking-[0.14em]';

function MenuGroupView({ title, items }: Drawn<typeof menuGroup>) {
  return (
    <MenuSection
      className="mt-1 border-hairline border-t pt-1 first:mt-0 first:border-t-0 first:pt-0"
      id={useId()}
    >
      {title === null ? null : <Header className={groupTitleClass}>{title}</Header>}
      {elementsOf(items)}
    </MenuSection>
  );
}

export const menuGroupUi = uiOf(menuGroup, {
  view: (props) => <MenuGroupView {...props} />,
  text: readsAsNothing,
});
