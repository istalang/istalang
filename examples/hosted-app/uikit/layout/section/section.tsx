/**
 * A section's view: its title (a toggle when collapsible, a chevron before it turning as it opens)
 * and description with its actions at their end, then its children, hidden while collapsed.
 *
 * - **A section in a section titles itself a step down** (a group's heading): the kit's rule is that
 *   a section holds none, but a view breaking it still reads as parent and child.
 */

import { ChevronRight } from 'lucide-react';
import { createContext, useContext, useState } from 'react';
import { Button } from 'react-aria-components';
import { focusRing } from '../../actions/button/button.tsx';
import { HEADINGS, HeadingText, titleText } from '../../content/heading/heading.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { TitledHeader } from '../titled-header.tsx';
import { section } from './section.schema.ts';

/** Whether what is drawn sits in a section already. */
const InSection = createContext(false);

function SectionView(props: Drawn<typeof section>) {
  const { title, description, actions, collapsible, defaultOpen, children } = props;
  const [open, setOpen] = useState(defaultOpen);
  const step = useContext(InSection) ? HEADINGS.group : HEADINGS.section;
  const shown = !collapsible || open;
  return (
    <section className={`flex flex-col gap-4 ${SIZE_CLASS}`}>
      <TitledHeader
        actions={actions}
        description={description}
        title={
          title === null ? null : (
            <HeadingText step={step}>
              {collapsible ? (
                <Button
                  aria-expanded={open}
                  className={`inline-flex items-center gap-1.5 rounded-sm text-start ${focusRing}`}
                  onPress={() => setOpen(!open)}
                >
                  <ChevronRight
                    aria-hidden="true"
                    className={`size-[0.85em] shrink-0 text-ink-2 transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : 'rtl:-scale-x-100'}`}
                  />
                  {title}
                </Button>
              ) : (
                title
              )}
            </HeadingText>
          )
        }
      />
      {shown ? <InSection.Provider value={true}>{elementsOf(children)}</InSection.Provider> : null}
    </section>
  );
}

export const sectionUi = uiOf(section, {
  view: (props) => <SectionView {...props} />,
  text: ({ title }) => titleText(HEADINGS.section, title),
});
