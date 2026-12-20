/**
 * A dialog's frame (kit: Dialog), over a dimmed page: its title and description, a close button, its
 * body scrolling inside while header and actions stay, its actions in an actions row at the end. The Dialog component
 * (P3d) and a view's `modal` (P2b) both draw in it, so a dialog looks one way. Escape, the close
 * button and a press outside call `onClose`; the dialog sets a size class, so its header, body and
 * actions read its width (a dialog sits on no page box: nothing else would give them one). Below
 * `sm` it is a full-screen sheet, actions at the bottom (the kit's compact dialog); the window
 * decides that, since a dialog sits on the page, not in a box; a body that ends in an actions row (a
 * confirm's, marked `data-actions` by actions-row.tsx) keeps it at the bottom too.
 *
 * - **Its title is a section's heading** (the design's Heading 2), its description in the
 *   secondary ink.
 * - **It is a focused task**: once its body draws a field, the first one takes focus (a modal's
 *   view draws after the frame opens, so the frame watches its body for it), unless the person
 *   moved focus already.
 */

import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { Dialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { ActionsRow } from '../actions/actions-row.tsx';
import { CloseButton } from '../actions/glyph-buttons.tsx';
import { HEADINGS } from '../content/heading/heading.tsx';
import { SIZE_CLASS } from '../kit/styling/size-class.ts';
import type { Child } from '../kit/ui.ts';
import { TitledHeader } from '../layout/titled-header.tsx';
import type { SizeName } from '../values/size/size.ts';
import { floatingClass } from './overlay.tsx';

/** A dialog's width by its size: 400, 560, 800 (the kit's). */
const widths: Readonly<Record<SizeName, string>> = {
  Sm: 'sm:max-w-100',
  Md: 'sm:max-w-140',
  Lg: 'sm:max-w-200',
};

/** What takes focus first in a dialog's body: a field a person types or picks in. */
const FIELD = ['input', 'textarea'].map((tag) => `${tag}:not([type=hidden]):not(:disabled)`).join();

/** Focus on the first field `body` draws, while focus is still on the dialog itself. */
function useFocusFirstField(body: RefObject<HTMLDivElement | null>, open: boolean) {
  useEffect(() => {
    const shown = body.current;
    if (!open || shown === null) {
      return;
    }
    const focusField = () => {
      const field = shown.querySelector<HTMLElement>(FIELD);
      const untouched = document.activeElement?.getAttribute('role') === 'dialog';
      if (field !== null && untouched) {
        field.focus();
      }
      return field !== null;
    };
    if (focusField()) {
      return;
    }
    const watching = new MutationObserver(() => {
      if (focusField()) {
        watching.disconnect();
      }
    });
    watching.observe(shown, { childList: true, subtree: true });
    return () => watching.disconnect();
  }, [body, open]);
}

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
  readonly size: SizeName;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly actions: readonly Child[];
  readonly children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  useFocusFirstField(body, open);
  return (
    <ModalOverlay
      className="fixed inset-0 z-50 flex items-center justify-center bg-(--scrim) data-entering:animate-[appBackdrop_var(--dur)] motion-reduce:animate-none sm:p-6"
      isDismissable={true}
      isOpen={open}
      onOpenChange={(opened) => (opened ? undefined : onClose())}
    >
      <Modal
        className={`${floatingClass} flex size-full rounded-lg flex-col shadow-dialog max-sm:rounded-none max-sm:border-0 sm:h-auto sm:max-h-[85dvh] ${widths[sized]}`}
      >
        <Dialog className={`flex min-h-0 flex-1 flex-col outline-none ${SIZE_CLASS}`}>
          <div className="p-6 pb-4">
            <TitledHeader
              actions={[]}
              close={<CloseButton label="Close" slot="close" />}
              description={description}
              title={
                <Heading className={`text-ink-1 ${HEADINGS.section.size}`} slot="title">
                  {title}
                </Heading>
              }
            />
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto px-6 max-sm:flex max-sm:flex-col max-sm:[&>[data-actions]:last-child]:mt-auto"
            ref={body}
          >
            {children}
          </div>
          <footer className="p-6 pt-4 max-sm:mt-auto">
            <ActionsRow buttons={actions} />
          </footer>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
