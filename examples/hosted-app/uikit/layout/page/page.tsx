/**
 * A page's view: its header (a back link above its title, its status beside it, its actions at its
 * end or, when its pane is compact, below it full width), then its children stacked 24 apart in a
 * body that sets the size class they read. Its padding steps with the pane: 16 compact, 24 regular,
 * 32 wide; its width is capped (1200, or 720 when Narrow).
 */

import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import type { z } from 'zod';
import { HEADINGS, HeadingText, titleText } from '../../content/heading/heading.tsx';
import { SIZE_CLASS } from '../../kit/styling/size-class.ts';
import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../children.ts';
import { TitledHeader } from '../titled-header.tsx';
import { page, type pageWidth } from './page.schema.ts';

const widths: Readonly<Record<z.output<typeof pageWidth>['_type'], string>> = {
  Normal: 'max-w-300',
  Narrow: 'max-w-180',
};

/** A page's frame, its header above its body: the platform's own pages (its chat) draw in it too. */
export function PageFrame({
  width = 'Normal',
  header,
  children,
}: {
  readonly width?: z.output<typeof pageWidth>['_type'];
  readonly header: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={`mx-auto flex w-full flex-col gap-6 p-4 @regular:p-6 @wide:p-8 ${widths[width]}`}
    >
      {header}
      <div className={`flex flex-col gap-6 ${SIZE_CLASS}`}>{children}</div>
    </div>
  );
}

export const pageUi = uiOf(page, {
  view: ({ title, description, back, status, actions, width, children }) => (
    <PageFrame
      header={
        <TitledHeader
          actions={actions}
          buttons={true}
          description={description}
          title={
            <>
              {back.length === 0 ? null : (
                <div className="flex items-center gap-1 text-sm">
                  <ChevronLeft aria-hidden="true" className="size-[1em] text-ink-3" />
                  {elementsOf(back)}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <HeadingText step={HEADINGS.page}>{title}</HeadingText>
                {elementsOf(status)}
              </div>
            </>
          }
        />
      }
      width={width._type}
    >
      {elementsOf(children)}
    </PageFrame>
  ),
  text: ({ title }) => titleText(HEADINGS.page, title),
});
