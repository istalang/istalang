/** A section's view: its children, under its title if it has one. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { section } from './section.schema.ts';

export const sectionUi = uiOf(section, {
  view: ({ title, children }) => (
    <section className="flex flex-col gap-2">
      {title === null ? null : <h3 className="font-medium">{title}</h3>}
      {elementsOf(children)}
    </section>
  ),
  text: ({ title }) => (title === null ? '' : `# ${title}`),
});
