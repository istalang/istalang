/**
 * A simple vertical list (kit: List), for records with a title and a line or two rather than many
 * columns: its items are its children (`listItem`). Paging, loading and `empty` are every
 * collection's (collection.schema.ts).
 */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { collection } from '../collection/collection.schema.ts';

export const list = defineComponent('List', {
  ...collection,
  items: nested({ trailing: true }),
});
