/**
 * A card's view: a bordered panel, its title and description with its small actions at their end,
 * its children (pulsing lines while `loading`), then its footer below a line. A pressable card is
 * one button (it holds no other, by the kit's rule), so it is pressed by keyboard as by pointer.
 *
 * - **It fills its box**, across and down: a pressable one is a button, which would shrink to its
 *   content, and cards side by side in a grid row end level.
 */

import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { ActionsRow } from '../../actions/actions-row.tsx';
import { focusRing } from '../../actions/button/button.tsx';
import { HEADINGS, HeadingText, titleText } from '../../content/heading/heading.tsx';
import { LoadingLines } from '../../feedback/loading-lines.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { type Drawn, uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { TitledHeader } from '../titled-header.tsx';
import { card } from './card.schema.ts';

/** Padding steps down with the card's own width: 16 compact, 24 from regular (the kit's table). */
const panel = `flex h-full w-full min-w-0 flex-col items-stretch justify-start gap-4 rounded-lg border border-hairline p-4 text-start @regular:p-6 ${SIZE_CLASS}`;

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
    <Button
      aria-busy={loading}
      className={`${panel} ${fill} cursor-pointer transition-colors hover:border-outline-variant ${focusRing}`}
      onPress={press}
    >
      {children}
    </Button>
  );
}

export const cardUi = uiOf(card, {
  view: ({ title, description, actions, footer, variant, press, loading, children }) => (
    <Box loading={loading} press={press} variant={variant}>
      <TitledHeader
        actions={actions}
        description={description}
        title={title === null ? null : <HeadingText step={HEADINGS.group}>{title}</HeadingText>}
      />
      {loading ? <LoadingLines /> : elementsOf(children)}
      {footer.length === 0 ? null : (
        <footer className="border-hairline border-t pt-4">
          <ActionsRow buttons={footer} />
        </footer>
      )}
    </Box>
  ),
  text: ({ title }) => titleText(HEADINGS.group, title),
});
