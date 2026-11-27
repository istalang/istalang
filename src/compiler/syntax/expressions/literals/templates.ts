/**
 * Template literal nodes (§3.1). Every template is sugar for the core expression it means
 * (checker/constructs/desugaring/templates.ts, which also computes a template without values or a
 * tag), so no phase after checking reads one.
 */

import type { NodeOf } from '../../tree/node.ts';
import type { Expression } from '../index.ts';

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
