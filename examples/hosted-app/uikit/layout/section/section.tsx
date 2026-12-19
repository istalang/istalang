/**
 * A section's view: its title (a toggle when collapsible) and description with its actions at their
 * end, then its children, hidden while collapsed.
 */

import { useState } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { SIZE_CLASS } from '../../kit/size-class.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { TitledHeader } from '../titled-header.tsx';
import { section } from './section.schema.ts';

function SectionView(props: Drawn<typeof section>) {
  const { title, description, actions, collapsible, defaultOpen, children } = props;
  const [open, setOpen] = useState(defaultOpen);
  const shown = !collapsible || open;
  return (
    <section className={`flex flex-col gap-4 ${SIZE_CLASS}`}>
      <TitledHeader
        actions={actions}
        description={description}
        title={
          title === null ? null : (
            <h2 className="font-semibold text-ink-1 text-pane-title">
              {collapsible ? (
                <Button
                  aria-expanded={open}
                  className={`rounded-sm ${focusRing}`}
                  onPress={() => setOpen(!open)}
                >
                  {title}
                </Button>
              ) : (
                title
              )}
            </h2>
          )
        }
      />
      {shown ? elementsOf(children) : null}
    </section>
  );
}

export const sectionUi = uiOf(section, {
  view: (props) => <SectionView {...props} />,
  text: ({ title }) => (title === null ? '' : `## ${title}`),
});
