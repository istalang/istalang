/**
 * A card's view: a bordered panel, its title and description with its small actions at their end,
 * its children, then its footer below a line. A pressable card is one button (it holds no other, by
 * the kit's rule), so it is pressed by keyboard as by pointer.
 */

import type { ReactNode } from 'react';
import { SIZE_CLASS } from '../../kit/size-class.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { TitledHeader } from '../titled-header.tsx';
import { card } from './card.schema.ts';

/** Padding steps down with the card's own width: 16 compact, 24 from regular (the kit's table). */
const panel = `flex flex-col gap-4 rounded-lg border border-hairline p-4 text-start @regular:p-6 ${SIZE_CLASS}`;

/** The card's box: a section, or one button when it is pressable. */
function Box({
  variant,
  press,
  loading,
  children,
}: Pick<Drawn<typeof card>, 'variant' | 'press' | 'loading'> & { readonly children: ReactNode }) {
  const fill = variant._type === 'Muted' ? 'bg-panel' : 'bg-surface-elevated';
  return press === null ? (
    <section aria-busy={loading} className={`${panel} ${fill}`}>
      {children}
    </section>
  ) : (
    <button
      aria-busy={loading}
      className={`${panel} ${fill} cursor-pointer transition-colors hover:border-outline-variant focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-focus-ring`}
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
      <TitledHeader
        actions={actions}
        description={description}
        title={
          title === null ? null : <h3 className="font-semibold text-ink-1 text-row">{title}</h3>
        }
      />
      {elementsOf(children)}
      {footer.length === 0 ? null : (
        <footer className="flex justify-end gap-2 border-hairline border-t pt-4">
          {elementsOf(footer)}
        </footer>
      )}
    </Box>
  ),
  text: ({ title }) => (title === null ? '' : `# ${title}`),
});
