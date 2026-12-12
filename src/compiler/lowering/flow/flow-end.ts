/**
 * An inline flow (a default or context constant initializer) gives its value before releasing
 * its registers, so disposal during release can read the new context constant (§7.1).
 */

import type { Register } from '../../../definition/operands.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeWriter } from '../functions/code/code-writer.ts';

/**
 * Where a flow's root gives its value: returning it; or into a register, made the instance's
 * context constant `name` where it is that constant's initializer, at its declaration's `span`.
 */
export type FlowEnd =
  | { readonly kind: 'return' }
  | { readonly kind: 'into'; readonly into: Register }
  | {
      readonly kind: 'contextConstant';
      readonly into: Register;
      readonly name: string;
      readonly span: AnchoredSpan;
    };

/**
 * Where an inline flow's root has given its value into `end`: the context constant made of it,
 * then everything it made let go of (the banner).
 */
export function givenInline(
  code: CodeWriter,
  end: Exclude<FlowEnd, { readonly kind: 'return' }>,
  first: number,
  span: AnchoredSpan,
): void {
  if (end.kind === 'contextConstant') {
    code.emit({ kind: 'makeContextConstant', span: end.span, name: end.name, value: end.into });
  }
  const ended = code.registersSince(first).filter((register) => register !== end.into);
  code.letGo(ended, span);
}
