/**
 * Starts what its label says (kit: Button). What a press does is its action (`responds`, `calls`,
 * `run`, kit/action.ista); one with none is a menu's trigger, which its menu opens (actions/menu).
 * One primary per Page, Card or Dialog is the app's rule to keep.
 */

import { z } from 'zod';
import { enumOf } from '../../kit/ista-types.ts';
import { action } from '../../kit/props.ts';
import { defineComponent } from '../../kit/schema.ts';
import { icon } from '../../values/icon/icon.schema.ts';
import { size } from '../../values/size/size.schema.ts';

export const buttonVariant = enumOf('ButtonVariant', ['Primary', 'Secondary', 'Ghost', 'Danger']);

export const button = defineComponent('Button', {
  label: z.string(),
  press: action({ optional: true }),
  variant: buttonVariant.default({ _type: 'Secondary' }),
  size: size.default({ _type: 'Md' }),
  icon: icon.nullable(),
  loading: z.boolean().default(false),
  disabled: z.boolean().default(false),
});
