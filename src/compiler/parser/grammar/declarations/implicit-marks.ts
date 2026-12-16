/**
 * An unmarked `async fn` with no type parameters is generic over its mark (§9.2): `async fn f()`
 * reads as `K async fn f<K in Persistence>()`, with a `K` no code can name. The parser puts that
 * mark parameter in the tree, so every phase sees an ordinary mark parameter and keeps no rule of
 * its own; only what prints a head as written leaves it out (`TypeBinder.isImplicit`).
 *
 * - Only a module's function, a static, a method or a trait's requirement takes it. A local function
 *   is of its written kind (§9.1) and declares no type parameters. A head with type
 *   parameters writes its own mark: generic code owns its mark. An extern can't be generic over its
 *   mark (§17.2), so an unmarked async one keeps the error asking for a word.
 * - Its name holds a character no identifier does, so it shadows nothing a head or body writes, an
 *   enclosing trait's `K` included. `Persistence` is resolved as a written one would be.
 * - Its nodes are empty, after the function's name, where written type parameters stand: an empty
 *   node holds no offset (syntax/tree/traversal.ts `nodesAt`), so nothing at a position finds them.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { TypeBinder, TypeParameters } from '../../../syntax/declarations/binders.ts';
import { awaits, type FunctionQualifiers } from '../../../syntax/tokens/words/qualifiers.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { NamedType } from '../../../syntax/types/index.ts';
import type { Parser } from '../../parser.ts';

/** The name of an implicit mark parameter, which no identifier spells. */
export const implicitMarkName = "K'";

/** What decides whether a function's head takes an implicit mark, as the parser read it. */
export interface MarkedHead {
  readonly qualifiers: FunctionQualifiers;
  readonly mark: NamedType | undefined;
  readonly typeParameters: TypeParameters;
  readonly isExtern: boolean;
  /** Whether it is a module's or a trait's function, not a local one. */
  readonly isTopLevel: boolean;
  readonly name: Identifier;
}

/**
 * `head`'s type parameters and mark, with the implicit mark parameter added where its head takes
 * one (the banner); as written otherwise.
 */
export function withImplicitMark(
  parser: Parser,
  head: MarkedHead,
): Pick<MarkedHead, 'typeParameters' | 'mark'> {
  const { qualifiers, mark, typeParameters } = head;
  const takesOne =
    awaits(qualifiers) &&
    qualifiers.kind === undefined &&
    mark === undefined &&
    typeParameters.length === 0 &&
    !head.isExtern &&
    head.isTopLevel;
  if (!takesOne) {
    return { typeParameters, mark };
  }
  const at = parser.textSpanOf(head.name.span).end;
  const span = parser.anchor({ start: at, end: at });
  const binder = implicitBinder(span);
  return { typeParameters: [binder], mark: namedType(span, binder.name) };
}

/** `K' in Persistence`, empty at `span`. */
function implicitBinder(span: AnchoredSpan): TypeBinder {
  const persistence = identifier(span, wellKnown.persistence.name);
  return {
    kind: 'TypeBinder',
    span,
    variance: undefined,
    isPack: false,
    name: identifier(span, implicitMarkName),
    condition: {
      kind: 'Condition',
      span,
      alternatives: [
        [
          {
            kind: 'ConditionPart',
            span,
            relation: 'in',
            operand: namedType(span, persistence),
          },
        ],
      ],
    },
    defaultType: undefined,
    isImplicit: true,
  };
}

function identifier(span: AnchoredSpan, text: string): Identifier {
  return { kind: 'Identifier', span, text };
}

/** The type `name` names, where it is the whole of it. */
function namedType(span: AnchoredSpan, name: Identifier): NamedType {
  return { kind: 'NamedType', span, path: [{ ...name }], typeArguments: [] };
}
