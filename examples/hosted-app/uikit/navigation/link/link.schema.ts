/**
 * Words that go somewhere (kit: Link): `href` navigates, opening a new tab with an arrow when
 * `external`; or `press` acts, for a link inside text (an action standing alone is a Button).
 */

import { z } from 'zod';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';

export const link = defineComponent('Link', {
  text: z.string(),
  href: z.string().nullable(),
  press: action({ optional: true }),
  external: z.boolean().default(false),
});
