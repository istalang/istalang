/**
 * The items a build can't tell the starts of, for a mistake in them (§17.3): a function whose
 * signature holds an error, which says neither whether it is a start nor its key, and, in a build of
 * every start, a constant with no value or with an error in its type, which may hold some. The build uses them, so it reports the
 * mistake; passing them over would build a program silently missing a start.
 */

import type { CheckedConstant, Checker } from '../../../../checker/check.ts';
import { namesDeclaration } from '../../../../checker/surface/qualified-names.ts';
import type { UsedCode } from '../../../../checker/surface/used-code.ts';
import { mentionsError } from '../../../../checker/types/parts/type-parts.ts';
import {
  declaredStartShapeOf,
  declaresTypeParameters,
} from '../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Declaration } from '../../../../syntax/declarations/index.ts';
import { bodyOf } from '../../../../syntax/tree/index.ts';
import { readStartName } from './start-name-text.ts';
import type { StartNames } from './start-names.ts';
import { hasMistakenSignature, ownItemsIn } from './starts.ts';

/**
 * Each such item among the starts `names` names, or every start's, used in `used`. The mistake may
 * stand in another item, as where a start's result is inferred from what it calls.
 */
export function unreadStarts(
  checker: Checker,
  names: StartNames | undefined,
  used: UsedCode,
): ReadonlySet<Declaration> {
  const written = names?.written.flatMap((text) => {
    const read = readStartName(checker.program, text);
    return read.kind === 'read' ? [read.name] : [];
  });
  const isAsked = (item: FunctionDeclaration) =>
    written === undefined
      ? !declaresTypeParameters(item)
      : written.some((name) => namesDeclaration(checker, name, item));
  const unread = new Set<Declaration>();
  for (const { item, tree } of ownItemsIn(checker.program)) {
    const isUnread =
      item.kind === 'VariableDeclaration'
        ? written === undefined && isUnreadConstant(checker.constantOf(item))
        : item.kind === 'FunctionDeclaration' &&
          declaredStartShapeOf(item, (each) => bodyOf(tree, each)).hasBody &&
          isAsked(item) &&
          hasMistakenSignature(checker.parametersOf(item), checker.resultOf(item));
    if (isUnread && item.kind !== 'Invalid') {
      used.use(item);
      unread.add(item);
    }
  }
  return unread;
}

function isUnreadConstant(constant: CheckedConstant | undefined): boolean {
  return constant?.form === undefined || mentionsError(constant.type);
}
