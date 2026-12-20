/** The one tone every component with a colour choice takes (kit-design.md §1). */

import { enumOf } from '../../kit/ista-types.ts';

export const tone = enumOf('Tone', ['Neutral', 'Info', 'Success', 'Warning', 'Danger'], {
  about:
    'What a status means, which `text`, `badge`, `alert`, `progress`, `timelineItem` and toasts show in colour: the only colour choice an app makes.',
  members: {
    Neutral:
      'No judgement: a draft, an archived item, a count. Plain ink on a plain surface; an `alert` shows the info icon, a toast none.',
    Info: 'Something is happening: in review, new, synced. A blue dot or bar on a pale blue wash; text in it keeps the secondary ink.',
    Success: 'Done and good: approved, paid, valid. Green.',
    Warning: 'Needs attention soon: due, low stock, partial. Amber.',
    Danger:
      'Failed or destructive: rejected, overdue, errors. Red; a toast in it stays until closed.',
  },
});
