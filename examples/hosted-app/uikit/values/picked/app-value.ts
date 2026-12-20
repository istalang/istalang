/**
 * An app's value the kit holds without knowing its type: a choice's value, a table's sort key. In a
 * schema it is a type parameter of what holds it (a kit struct or a component, generic in it), a
 * `String` unless the caller's own values say otherwise, bound so it crosses as its JSON. Only its
 * name differs from one holder to the next; the kit keys it on the screen through value-key.ts.
 */

import { z } from 'zod';
import { istaNames } from '../../kit/ista-types.ts';

/** An app's value as it crosses: the JSON of whatever the app gave. */
export type AppValue = unknown;

/** An app's value in a schema: the type parameter `name` of what holds it. It is never none, a
 * holder that may hold none saying so with `.nullable()` (a select's pick), so an optional editable
 * of one (Steps' `revisit`) crosses `null` only when left out (schema.ts). */
export const appValue = (name: string) =>
  z
    .custom<AppValue>((value) => value !== null)
    .register(istaNames, {
      kind: 'param',
      name,
      bound: [{ name: 'Inert' }, { name: 'Encodable', module: '/std/json' }],
      fallback: 'String',
    });
