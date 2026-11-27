/**
 * What a template stands for (§3.1), read off the syntax: a template without values or a tag is its
 * text, as a string literal is, so compile time computes it. Every template is sugar for the core
 * expression it means (checker/desugaring/templates.ts), so no other phase reads one.
 */

import type { NodeOf } from '../../tree/node.ts';
import type { Expression } from '../index.ts';

/** The text `template` is when it has no values or tag; undefined otherwise. */
export function constantTextOf(template: TemplateLiteral): string | undefined {
  return template.tag === undefined && template.values.length === 0
    ? (template.texts[0]?.value ?? '')
    : undefined;
}

/**
 * `` `text ${value} text` ``, or `` tag`…` `` calling `tag` with the texts and the values. `texts`
 * has one more item than `values`: the text before each value, and the text after the last.
 */
export interface TemplateLiteral extends NodeOf<'TemplateLiteral'> {
  readonly tag: Expression | undefined;
  readonly texts: readonly TemplateText[];
  readonly values: readonly Expression[];
}

/** The decoded text between a template's values. */
export interface TemplateText extends NodeOf<'TemplateText'> {
  readonly value: string;
}
