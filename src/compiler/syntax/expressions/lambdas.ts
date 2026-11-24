/**
 * Lambda nodes (§6.4): a function value written where an expression stands.
 */

import type { FunctionQualifiers } from '../tokens/modifiers.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { TypeNode } from '../types/index.ts';
import type { Expression } from './index.ts';
import type { Parameter } from './parameters.ts';

/** `fn(x): x * 2`, `async fn(msg): …`, and `fn f(n): …`, whose name is visible only inside. */
export interface Lambda extends NodeOf<'Lambda'> {
  readonly qualifiers: FunctionQualifiers;
  readonly name: Identifier | undefined;
  readonly parameters: readonly (Parameter | Invalid)[];
  readonly returnType: TypeNode | undefined;
  readonly body: Expression;
}
