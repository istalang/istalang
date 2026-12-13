/**
 * A framed group of nodes (a section, a step, a repeat, a variant): a panel, or, inside another, a
 * lighter inner panel, so nesting reads without boxes stacking up. Every framed group goes through
 * here, so the panel-or-inner choice and the title block have one home.
 *
 * - A `fieldset` is titled by its `legend`, floated so it lays out as the title block does in a
 *   section, rather than on the border.
 * - A `collapsible` group is a `details`, its title block the `summary`, beside a chevron.
 * - A `bare` group, under a layout that hides its children's labels (a table's cell, whose column
 *   header names it), has no frame, and its title is for assistive tech only.
 */

import { ChevronDown } from 'lucide-react';
import { createContext, type ReactNode, useContext } from 'react';
import { cx, hint, innerPanel, panel, panelTitle } from './styles.ts';

/** Whether a frame is drawn inside another. */
const Framed = createContext(false);

type FrameKind = 'section' | 'collapsible' | 'fieldset';

export function Frame({
  as: kind,
  title,
  description = null,
  bare = false,
  children,
}: {
  readonly as: FrameKind;
  readonly title: string | null;
  readonly description?: string | null;
  readonly bare?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const nested = useContext(Framed);
  const box = nested ? innerPanel : panel;
  const heading =
    title === null && description === null ? null : (
      <span
        className={cx('grid gap-1', kind === 'fieldset' && 'float-left w-full', bare && 'sr-only')}
      >
        {title === null ? null : (
          <TitleOf kind={kind} className={nested ? panelTitle : cx(panelTitle, 'text-lg')}>
            {title}
          </TitleOf>
        )}
        {description === null ? null : <span className={hint}>{description}</span>}
      </span>
    );
  if (kind === 'collapsible') {
    return (
      <Framed value={true}>
        <details open={true} className={cx('group min-w-0', box)}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
            {heading}
            <ChevronDown
              aria-hidden={true}
              className="size-5 shrink-0 text-fb-muted transition-transform duration-200 group-open:rotate-180"
            />
          </summary>
          <div className="grid gap-5 pt-5">{children}</div>
        </details>
      </Framed>
    );
  }
  const Tag = kind;
  return (
    <Framed value={true}>
      <Tag className={cx('grid min-w-0', bare ? 'gap-2' : cx('gap-5', box))}>
        {heading}
        {children}
      </Tag>
    </Framed>
  );
}

/** A frame's title element: a fieldset's legend, a section's heading. */
function TitleOf({
  kind,
  className,
  children,
}: {
  readonly kind: FrameKind;
  readonly className: string;
  readonly children: string;
}): ReactNode {
  return kind === 'fieldset' ? (
    <legend className={className}>{children}</legend>
  ) : (
    <h3 className={className}>{children}</h3>
  );
}
