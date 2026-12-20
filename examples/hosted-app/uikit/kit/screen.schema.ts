/**
 * What a view and the platform's renderer exchange, as messages between the view and the endpoint
 * named `"screen"` in the person's browser: the renderer sends an `Input`, the view answers each
 * with an `Output`. Declared once here, generated as the view's ista types (kit/input.ista,
 * covering.ista, output.ista) and read by the page as these schemas' types (platform/web/screen.ts),
 * so neither side mirrors the other.
 *
 * - A drawing is the view's root component as its node (component.ista): `_type` and its props,
 *   nested components as arrays. An event names a field path from the root (`/children/1/value`).
 *   What did nothing is told as a toast (toast.ista), never kept in the output.
 * - A view a modal covers says so (`covered`): the renderer draws the modal's own view, by its name,
 *   in a dialog over this one's pane, and sends it what the person does there. The opener knows its
 *   modal, so the platform derives nothing from instance names.
 */

import { z } from 'zod';
import type { Node } from '../components.ts';
import { size } from '../values/size/size.schema.ts';
import { json, structOf, variantsOf } from './ista-types.ts';

/** `Opened` when a pane shows the view, and again whenever the browser reconnects; `Dismissed`
 * when the person closes the dialog it shows in; an `Event` at a node's path. */
export const input = variantsOf('Input', {
  Opened: {},
  Dismissed: {},
  Event: { node: z.string(), value: json<unknown>() },
});

/** A modal over a view: the view drawn in it, by name, and its dialog's frame. */
export const covering = structOf('Covering', {
  view: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  size,
});

export const output = structOf('Output', {
  drawing: json<Node>(),
  covered: covering.nullable(),
});
