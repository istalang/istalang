/**
 * A card's view: a bordered panel, its title and description with its small actions at their end,
 * its children, then its footer below a line. A pressable card is one button (it holds no other, by
 * the kit's rule), so it is pressed by keyboard as by pointer.
 */

import type { ReactNode } from 'react';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { card } from './card.schema.ts';

const panel = 'flex flex-col gap-4 rounded-xl border border-slate-200 p-6 text-start';

/** The card's box: a section, or one button when it is pressable. */
function Box({
  variant,
  press,
  loading,
  children,
}: Pick<Drawn<typeof card>, 'variant' | 'press' | 'loading'> & { readonly children: ReactNode }) {
  const fill = variant._type === 'Muted' ? 'bg-slate-50' : 'bg-white';
  return press === null ? (
    <section aria-busy={loading} className={`${panel} ${fill}`}>
      {children}
    </section>
  ) : (
    <button
      aria-busy={loading}
      className={`${panel} ${fill} hover:border-sky-800/50`}
      onClick={press}
      type="button"
    >
      {children}
    </button>
  );
}

export const cardUi = uiOf(card, {
  view: ({ title, description, actions, footer, variant, press, loading, children }) => (
    <Box loading={loading} press={press} variant={variant}>
      {title === null && description === null && actions.length === 0 ? null : (
        <header className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            {title === null ? null : <h3 className="font-semibold">{title}</h3>}
            {description === null ? null : <p className="text-slate-500 text-sm">{description}</p>}
          </div>
          {actions.length === 0 ? null : <div className="flex gap-2">{elementsOf(actions)}</div>}
        </header>
      )}
      {elementsOf(children)}
      {footer.length === 0 ? null : (
        <footer className="flex justify-end gap-2 border-slate-200 border-t pt-4">
          {elementsOf(footer)}
        </footer>
      )}
    </Box>
  ),
  text: ({ title }) => (title === null ? '' : `# ${title}`),
});
