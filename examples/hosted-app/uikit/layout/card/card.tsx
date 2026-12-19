/** A card's view: a bordered panel under its title. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { card } from './card.schema.ts';

export const cardUi = uiOf(card, {
  view: ({ title, children }) => (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-semibold text-lg">{title}</h2>
      {elementsOf(children)}
    </section>
  ),
  text: ({ title }) => `# ${title}`,
});
