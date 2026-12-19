/**
 * How a run of things lines up along its own direction: to its start, its end, or spread with the
 * first at the start (kit: Row's and Actions' `justify`/`align`). One list beside `align`, which
 * lines things up across.
 */

import { enumOf } from '../../kit/ista-types.ts';

export const justify = enumOf('Justify', ['Start', 'End', 'Between']);
