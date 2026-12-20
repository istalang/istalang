/** A dialog's view: the kit's dialog frame, open while its state holds, closing by setting it false. */

import { uiOf } from '../../kit/ui.ts';
import { elementsOf } from '../../layout/children.ts';
import { DialogFrame } from '../dialog-frame.tsx';
import { dialog } from './dialog.schema.ts';

export const dialogUi = uiOf(dialog, {
  view: ({ title, open, description, size, actions, children }) => (
    <DialogFrame
      actions={actions}
      description={description}
      onClose={() => open.edit(false)}
      open={open.value}
      size={size._type}
      title={title}
    >
      {elementsOf(children)}
    </DialogFrame>
  ),
  text: ({ title, open }) => (open ? `[${title}]` : ''),
});
