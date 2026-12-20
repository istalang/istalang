/**
 * One scale for a control's size and a container's gap alike, so no component keeps a size list of
 * its own.
 */

import { enumOf } from '../../kit/ista-types.ts';
import { REGULAR_FROM, SMALL_WINDOW } from '../../kit/styling/size-class.ts';

export const size = enumOf('Size', ['Sm', 'Md', 'Lg'], {
  about:
    "The one scale of sizes, for a control and for a container's gap alike; what each step means depends on who reads it.",
  members: {
    Sm: `Small. A gap of 8 px; a 32 px \`button\` or \`iconButton\` (40 px in a compact box, under ${REGULAR_FROM} px wide); 13.5 px \`text\`; a 24 px \`avatar\`; a 14 px \`spinner\`; a 400 px \`dialog\` (a full-screen sheet in a window under ${SMALL_WINDOW} px).`,
    Md: 'Medium, what most things default to. A gap of 16 px; a 40 px button (44 px compact); 15 px text; a 32 px avatar; a 20 px spinner; a 560 px dialog.',
    Lg: 'Large. A gap of 24 px; a 48 px button, compact too; a 44 px avatar; a 28 px spinner; an 800 px dialog. `text` has no step here: it reads as Md.',
  },
});
