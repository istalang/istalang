/** A list beside `align`, which keeps the across; this one is for along (Row's and Actions'). */

import { enumOf } from '../../kit/ista-types.ts';
import { REGULAR_FROM } from '../../kit/styling/size-class.ts';

export const justify = enumOf('Justify', ['Start', 'End', 'Between'], {
  about: `How a \`row\`'s children, or the buttons of \`actions\`, spread along it; \`actions\` stacks its buttons full width in a compact box (under ${REGULAR_FROM} px wide), where this has no effect.`,
  members: {
    Start: 'Packed at the start, which flips with the reading direction.',
    End: 'Packed at the end.',
    Between:
      'Spread to both ends. A `row` puts its first child at the start, its last at the end and the rest evenly between; `actions` puts the first button at the start and the others together at the end (Delete … Cancel, Save).',
  },
});
