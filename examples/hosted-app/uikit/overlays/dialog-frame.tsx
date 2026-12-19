/**
 * A dialog's frame (kit: Dialog), over a dimmed page: its title and description, a close button, its
 * body scrolling inside while header and actions stay, its actions in an actions row at the end. The Dialog component
 * (P3d) and a view's `modal` (P2b) both draw in it, so a dialog looks one way. Escape, the close
 * button and a press outside call `onClose`; the dialog sets a size class, so its header, body and
 * actions read its width (a dialog sits on no page box: nothing else would give them one). Below `sm` it is a full-screen sheet, actions at the bottom (the kit's compact
 * dialog); the window decides that, since a dialog sits on the page, not in a box.
 */

import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import type { z } from 'zod';
import { ActionsRow } from '../actions/actions-row.tsx';
import { iconButtonClass } from '../actions/button/button.tsx';
import { SIZE_CLASS } from '../kit/size-class.ts';
import type { Child } from '../kit/ui.ts';
import type { size } from '../values/size/size.schema.ts';
import { floatingClass } from './overlay.tsx';

/** A dialog's width by its size: 400, 560, 800 (the kit's). */
const widths: Readonly<Record<z.output<typeof size>['_type'], string>> = {
  Sm: 'sm:max-w-100',
  Md: 'sm:max-w-140',
  Lg: 'sm:max-w-200',
};

export function DialogFrame({
  title,
  description,
  size: sized,
  open,
  onClose,
  actions,
  children,
}: {
  readonly title: string;
  readonly description: string | null;
  readonly size: z.output<typeof size>['_type'];
  readonly open: boolean;
  readonly onClose: () => void;
  readonly actions: readonly Child[];
  readonly children: ReactNode;
}) {
  return (
    <ModalOverlay
      className="fixed inset-0 z-50 flex items-center justify-center bg-(--scrim) data-entering:animate-[appBackdrop_var(--dur)] motion-reduce:animate-none sm:p-6"
      isDismissable={true}
      isOpen={open}
      onOpenChange={(opened) => (opened ? undefined : onClose())}
    >
      <Modal
        className={`${floatingClass} flex size-full flex-col shadow-dialog max-sm:rounded-none sm:h-auto sm:max-h-[85dvh] ${widths[sized]}`}
      >
        <Dialog className={`flex min-h-0 flex-1 flex-col outline-none ${SIZE_CLASS}`}>
          <header className="flex items-start justify-between gap-4 p-6 pb-4">
            <div className="flex flex-col gap-1">
              <Heading className="font-semibold text-ink-1 text-pane-title" slot="title">
                {title}
              </Heading>
              {description === null ? null : <p className="text-ink-2 text-sm">{description}</p>}
            </div>
            <Button aria-label="Close" className={iconButtonClass('Ghost', 'Sm')} slot="close">
              <X aria-hidden="true" className="size-5" />
            </Button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-6">{children}</div>
          <footer className="p-6 pt-4 max-sm:mt-auto">
            <ActionsRow buttons={actions} />
          </footer>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
