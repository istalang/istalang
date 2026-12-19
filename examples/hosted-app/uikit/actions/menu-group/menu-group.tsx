/** A menu group's view: its items under its title, a line above it but at the menu's top. */

import { useId } from 'react';
import { Header, MenuSection } from 'react-aria-components';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf, readsAsNothing } from '../../layout/children.ts';
import { menuGroup } from './menu-group.schema.ts';

function MenuGroupView({ title, items }: Drawn<typeof menuGroup>) {
  return (
    <MenuSection
      className="mt-1 border-hairline border-t pt-1 first:mt-0 first:border-t-0 first:pt-0"
      id={useId()}
    >
      {title === null ? null : (
        <Header className="px-2.5 py-1.5 font-medium text-badge text-ink-3">{title}</Header>
      )}
      {elementsOf(items)}
    </MenuSection>
  );
}

export const menuGroupUi = uiOf(menuGroup, {
  view: (props) => <MenuGroupView {...props} />,
  text: readsAsNothing,
});
