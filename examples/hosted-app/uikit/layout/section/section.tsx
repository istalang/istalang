/**
 * A section's view: its title (a toggle when collapsible) and description with its actions at their
 * end, then its children, hidden while collapsed.
 */

import { useState } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { section } from './section.schema.ts';

function SectionView(props: Drawn<typeof section>) {
  const { title, description, actions, collapsible, defaultOpen, children } = props;
  const [open, setOpen] = useState(defaultOpen);
  const shown = !collapsible || open;
  return (
    <section className="flex flex-col gap-4">
      {title === null && description === null && actions.length === 0 ? null : (
        <header className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            {title === null ? null : (
              <h2 className="font-semibold text-lg">
                {collapsible ? (
                  <button aria-expanded={open} onClick={() => setOpen(!open)} type="button">
                    {title}
                  </button>
                ) : (
                  title
                )}
              </h2>
            )}
            {description === null ? null : <p className="text-slate-500 text-sm">{description}</p>}
          </div>
          {actions.length === 0 ? null : <div className="flex gap-2">{elementsOf(actions)}</div>}
        </header>
      )}
      {shown ? elementsOf(children) : null}
    </section>
  );
}

export const sectionUi = uiOf(section, {
  view: (props) => <SectionView {...props} />,
  text: ({ title }) => (title === null ? '' : `## ${title}`),
});
