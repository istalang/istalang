/** The one tone every component with a colour choice takes (kit-design.md §1): what a status means. */

import { enumOf } from '../../kit/ista-types.ts';

export const tone = enumOf('Tone', ['Neutral', 'Info', 'Success', 'Warning', 'Danger']);
