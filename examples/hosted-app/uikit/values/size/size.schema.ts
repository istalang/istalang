/**
 * The one size scale: a control's size (a button, an avatar) and a container's gap (8, 16, 24)
 * alike, so no component keeps a size list of its own.
 */

import { enumOf } from '../../kit/ista-types.ts';

export const size = enumOf('Size', ['Sm', 'Md', 'Lg']);
