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
import type { Node } from '../../uikit/components.ts';
import { placedNodesOf } from '../../uikit/drawing.tsx';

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
 * The first node of `type` in `drawing`, in drawing order, the one labelled `label` when given (its
 * `label`, `title`, `text` or `id`), with its path: found by what the screen shows, so a test follows
 * a screen's layout changes.
 */
export function placedNodeOf(
  drawing: Node | null | undefined,
  type: string,
  label?: string,
): readonly [path: string, node: Node] {
  const labelled = (node: Node) => {
    const { label: named, title, text, id } = node as Record<string, unknown>;
    return label === undefined || [named, title, text, id].includes(label);
  };
  const found = placedNodesOf(drawing).find(([, node]) => node._type === type && labelled(node));
  if (found === undefined) {
    throw new Error(`no ${type} ${label ?? ''} in the drawing`);
  }
  return found;
}

/** Where a person's edit or press of `field` on that node lands (`/children/1/value`). */
export const pathOf = (
  drawing: Node | null | undefined,
  type: string,
  label: string | undefined,
  field: string,
) => `${placedNodeOf(drawing, type, label)[0]}/${field}`;
