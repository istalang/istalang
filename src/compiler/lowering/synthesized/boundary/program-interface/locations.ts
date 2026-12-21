/**
 * Where what a program's interface describes is written (description.ts): `<module>:<line>:<column>`,
 * one-based, as a trace writes one, and the problems met describing it, each at one.
 */

import { lineMapOf } from '../../../../../foundation/text/line-map.ts';
import { locationText } from '../../../../../foundation/text/locations.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { programModule } from '../../../../program/modules.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ExternConstantDeclaration,
} from '../../../../syntax/declarations/index.ts';
import { type AnchoredSpan, spanIn } from '../../../../syntax/tree/positions.ts';
import type { Lowering } from '../../../context.ts';
import type { ExportProblem } from './constant-export.ts';

/** A part of an exported value the export can't write, at its location. */
export interface DescribedProblem {
  readonly location: string;
  readonly message: string;
}

/** `problems`, each at the location `locate` gives its path. */
export function located(
  problems: readonly ExportProblem[],
  locate: (path: ExportProblem['path']) => string,
): readonly DescribedProblem[] {
  return problems.map(({ path, message }) => ({ location: locate(path), message }));
}

/** Where `declaration` is named. */
export function declarationLocation(
  lowering: Lowering,
  declaration: FunctionDeclaration | ConstantDeclaration | ExternConstantDeclaration,
): string {
  return locationIn(
    lowering,
    lowering.checker.moduleOf(declaration),
    declaration.kind === 'VariableDeclaration' ? declaration.span : declaration.name.span,
  );
}

/** `<module>:<line>:<column>` of where `at` starts in `module`. */
export function locationIn(lowering: Lowering, module: ModuleId, at: AnchoredSpan): string {
  const { tree } = programModule(lowering.checker.program, module);
  return locationText(module, lineMapOf(tree.source).positionAt(spanIn(tree, at).start));
}
