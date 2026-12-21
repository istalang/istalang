/**
 * A declaration's or a field's annotations read through themselves (§5.1, §5.5): an annotation's
 * value calls `annotation`, which compile time answers from the annotations being checked, its
 * own item's or, through others, a later one coming back to it. Every item of such a cycle stands
 * with no annotations, and each reports it at the annotations whose values call `annotation`, the
 * reads that close it; one reaching it only through a constant reports at its first annotation,
 * the constant reporting its own cycle (5027).
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Annotatable, Annotation } from '../../../syntax/items.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { isLanguageFunction } from '../../surface/declared/language-functions.ts';

/** Reports the cycle `item`'s annotations, of `module`, stand on. */
export function reportAnnotationCycle(
  checker: CheckerContext,
  module: ModuleId,
  item: Annotatable,
): void {
  const annotations = item.annotations ?? [];
  const reading = annotations.filter((annotation) => readsAnnotations(checker, module, annotation));
  for (const annotation of reading.length > 0 ? reading : annotations.slice(0, 1)) {
    checker.report(module, checkerDiagnostics.annotationCycle(annotation.span));
  }
}

/** Whether `annotation`'s value names the prelude's `annotation`, a read of annotations. */
function readsAnnotations(checker: CheckerContext, module: ModuleId, annotation: Annotation) {
  return nodesUnder(checker.inputs.treeOf(module), annotation.value).some((node) => {
    const entity = node.kind === 'Identifier' ? checker.bindings.entityOf(module, node) : undefined;
    return (
      entity?.kind === 'functions' &&
      entity.overloads.some((declaration) =>
        isLanguageFunction(checker, wellKnown.annotation, declaration),
      )
    );
  });
}
