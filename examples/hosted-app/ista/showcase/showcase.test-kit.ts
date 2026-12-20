/**
 * The showcase app (ista/showcase) installed alone, as the tests of its screens open its pages
 * (platform/installation/opened.test-kit.ts).
 *
 * - The page opened is the app's first spawn, so its view is `VIEW` and a modal the view opens
 *   first `MODAL`, whichever page it is.
 */

import type { World } from '../../host/host.test-kit.ts';
import {
  appWorld,
  modalOfView,
  opened,
  viewOfPage,
} from '../../platform/installation/opened.test-kit.ts';

/** The app's key as installed. */
export const APP = 'showcase';
/** The opened page's view. */
export const VIEW = viewOfPage(APP);
/** The modal the view opens first. */
export const MODAL = modalOfView(VIEW);

/** A world with the showcase installed alone. */
export const showcaseWorld = appWorld('showcase', APP);

/** The showcase's `page` opened by Sara. */
export const showcaseOpened = (world: World, page: string) => opened(world, APP, page);

/**
 * The field path of `field` on the first node of `type` in `drawing`, in drawing order, the one
 * labelled `label` when given (its `label`, `title`, `text` or `id`): where a person's edit or press
 * lands (`/children/1/value`), found by what the screen shows so a test follows a screen's layout
 * changes.
 */
export function pathOf(drawing: unknown, type: string, label: string | undefined, field: string) {
  const found = (node: unknown, path: string): string | undefined => {
    if (typeof node !== 'object' || node === null) {
      return undefined;
    }
    const record = node as Record<string, unknown>;
    const named =
      label === undefined || [record.label, record.title, record.text, record.id].includes(label);
    if (record._type === type && named) {
      return `${path}/${field}`;
    }
    for (const [key, value] of Object.entries(record)) {
      const hit = found(value, `${path}/${key}`);
      if (hit !== undefined) {
        return hit;
      }
    }
    return undefined;
  };
  const at = found(drawing, '');
  if (at === undefined) {
    throw new Error(`no ${type} ${label ?? ''} in the drawing`);
  }
  return at;
}
