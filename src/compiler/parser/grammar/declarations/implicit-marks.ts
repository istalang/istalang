/**
 * An unmarked `async fn` with no type parameters is generic over its mark (§9.2): `async fn f()`
 * reads as `K async fn f<K in Persistence>()`, with a `K` no code can name. The parser puts that
 * mark parameter in the tree, so every phase sees an ordinary mark parameter and keeps no rule of
 * its own. What reads a head as written leaves it out (`writtenTypeParametersOf`, `writtenMarkOf`),
 * and the binder puts it in no scope (binder constructs/declarations.ts `bindMark`).
 *
 * - Only a module's function, a static, a method or a trait's requirement takes it. A local function
 *   is of its written kind (§9.1) and declares no type parameters. A head with type
 *   parameters writes its own mark: generic code owns its mark. An extern can't be generic over its
 *   mark (§17.2), so an unmarked async one keeps the error asking for a word.
 * - No scope holds it, so its name is only what a message prints for it: `async`, as in "async code
 *   calls nothing live". Rejected: `K'`, a name no identifier spells, which messages then showed as
 *   if it were written; `K`, which reads as a parameter the code declares.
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

/** How messages name an implicit mark parameter (the banner). */
const implicitMarkName = 'async';

/** What decides whether a function's head takes an implicit mark, as the parser read it. */
export interface MarkedHead {
  readonly qualifiers: FunctionQualifiers;
  readonly mark: NamedType | undefined;
  readonly typeParameters: TypeParameters;
  readonly isExtern: boolean;
  /** Whether it is a function declared in a body, not a module's or a trait's. */
  readonly isLocal: boolean;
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
    !head.isLocal;
  if (!takesOne) {
    return { typeParameters, mark };
  }
  const at = parser.textSpanOf(head.name.span).end;
  const span = parser.anchor({ start: at, end: at });
  const binder = implicitBinder(span);
  return { typeParameters: [binder], mark: namedType(span, binder.name) };
}

/** The implicit mark parameter, `in Persistence`, named `implicitMarkName` and empty at `span`. */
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
