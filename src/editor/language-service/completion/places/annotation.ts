/**
 * An annotation's place (§5.5): its struct's name after `@`. Its literal is a literal field's
 * place (literal-field.ts), as the parser reads it even with no item after it to annotate (an
 * Invalid holds it then), and a qualifier's `.` a member's.
 *
 * - Any struct annotates fields and functions, for tools to read, while a statement takes only
 *   `@Waypoint`: so a statement's annotation offers that one struct, any other item's every
 *   visible struct, and the namespaces a qualified one may be reached through.
 * - An annotation stands before its item, so an `@` after one on its line takes nothing, as where
 *   the item still lacks the part the `@` stands for (`let x = @`, `a: @`).
 */

import type { Entity } from '../../../../compiler/binder/entities/index.ts';
import type { TypeEntity } from '../../../../compiler/binder/entities/types.ts';
import {
  canAnnotate,
  statementPlace,
} from '../../../../compiler/checker/surface/declared/annotations/checked-annotation.ts';
import { parserDiagnostics } from '../../../../compiler/parser/diagnostics.ts';
import type { Statement } from '../../../../compiler/syntax/statements/index.ts';
import type { Invalid } from '../../../../compiler/syntax/tree/node.ts';
import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { Candidate } from '../candidate.ts';
import type { Cursor } from '../cursor.ts';
import type { ParsedPlace } from '../placeholder/index.ts';
import { visibleNames } from '../visible.ts';

type AnnotationPlace = Extract<ParsedPlace, { readonly kind: 'annotation' }>;
type PlaceholderParse = AnnotationPlace['parsed'];

export function offerAnnotation(cursor: Cursor, { parsed }: AnnotationPlace): readonly Candidate[] {
  return cursor.before?.kind === '@' ? annotationNames(cursor, parsed) : [];
}

/**
 * The structs, or the namespaces reaching them, that may annotate the item the `@` is on: the
 * annotation's own item, or what the parser kept of an annotation with no item after it. Where
 * the parser takes no annotation, as among a `match`'s cases or after an item, it says so: nothing.
 */
function annotationNames(cursor: Cursor, parsed: PlaceholderParse): readonly Candidate[] {
  const { chain } = parsed;
  const annotationIndex = chain.findLastIndex(({ kind }) => kind === 'Annotation');
  const itemIndex = annotationIndex === -1 ? chain.length - 1 : annotationIndex - 1;
  const item = chain[itemIndex];
  if (isMisplaced(cursor, parsed)) {
    return [];
  }
  const holder = chain[itemIndex - 1];
  if (holder?.kind === 'Fields') {
    // An anonymous struct's field takes no annotation (§5.5).
    return [];
  }
  const statement =
    holder?.kind === 'Block' ? holder.statements.find((each) => each === item) : undefined;
  const takes = statement === undefined ? 'struct' : waypointOrStruct(statement);
  const waypoint = cursor.checker.wellKnownEntity(wellKnown.waypoint);
  return visibleNames(cursor, (entity) => {
    if (takes === 'struct') {
      return entity.kind === 'namespace' || isAnnotation(entity);
    }
    return takes === 'waypoint' && entity === waypoint;
  });
}

/**
 * What a statement of a body may carry (§5.5, `statementPlace`): a local function's any
 * struct, a statement that waits `@Waypoint`, any other nothing. An annotation with no statement
 * after it yet may still be a waiting one's.
 */
function waypointOrStruct(statement: Statement | Invalid): 'struct' | 'waypoint' | 'nothing' {
  if (statement.kind === 'Invalid') {
    return 'waypoint';
  }
  const place = statementPlace(statement);
  if (place.kind !== 'statement') {
    return 'struct';
  }
  return place.waits ? 'waypoint' : 'nothing';
}

/** Whether the parser reported the `@` before the cursor as standing where nothing takes one. */
function isMisplaced({ before }: Cursor, { tree }: PlaceholderParse): boolean {
  const at = before?.span.start ?? -1;
  return tree.diagnostics.some(
    ({ code, span }) => refusedPlaces.has(code) && span.start <= at && at < span.end,
  );
}

const { misplacedAnnotation, trailingAnnotation } = parserDiagnostics;
const refusedPlaces: ReadonlySet<number> = new Set([
  misplacedAnnotation.code,
  trailingAnnotation.code,
]);

function isAnnotation(entity: Entity | undefined): entity is TypeEntity {
  return entity?.kind === 'type' && canAnnotate(entity);
}
