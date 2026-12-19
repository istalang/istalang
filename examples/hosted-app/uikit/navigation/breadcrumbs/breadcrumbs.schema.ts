/**
 * The path to the current page (kit: Breadcrumbs): its crumbs are its children, the last the current
 * page. A crumb is a component of its own, since what pressing it does is an action, which no value
 * in a list can hold.
 */

import { nested } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const breadcrumbs = defineComponent('Breadcrumbs', {
  children: nested({ trailing: true }),
});
