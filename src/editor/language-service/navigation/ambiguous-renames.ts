/**
 * A name a `*` import brings beside another of that name is ambiguous where a module uses it
 * (§13.1, 4022), and such a use denotes neither, so no reference reaches it. Renaming either
 * declaration would settle what the use means, so a declaration some module's ambiguous use names is
 * refused; the ambiguity is the module's own to settle.
 *
 * Only a reported use counts: an ambiguous name a module never uses means nothing there to change.
 */

import { binderDiagnostics } from '../../../compiler/binder/diagnostics.ts';
import type { Entity } from '../../../compiler/binder/entities/index.ts';
import { checkProgram } from '../../../compiler/checker/check.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import type { Program } from '../../../compiler/program/program.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { textOf } from '../../../foundation/text/span.ts';
import { type DeclaredAt, spelledName } from './declarations.ts';

/** A name a module uses where its `*` imports make it ambiguous. */
interface AmbiguousUse {
  readonly module: ModuleId;
  readonly text: string;
}

const ambiguousUses = new WeakMap<Program, readonly AmbiguousUse[]>();

/** Why renaming the declaration at `at` is refused, where some module's ambiguous use names it. */
export function ambiguousRenameRefusal(
  program: Program,
  { declared, at }: DeclaredAt,
): string | undefined {
  const text = spelledName(at.name);
  const { bindings } = checkProgram(program);
  const brings = (entity: Entity) =>
    'entity' in declared
      ? entity === declared.entity
      : declared.kind === 'function' &&
        entity.kind === 'functions' &&
        entity.overloads.includes(declared.declaration);
  const naming = usesOf(program).find(
    (use) => use.text === text && bindings.topLevelEntities(use.module).some(brings),
  );
  return naming === undefined
    ? undefined
    : `\`${text}\` is ambiguous in \`${naming.module}\`, which a \`*\` import brings it to beside another of that name (§13.1); renaming it would settle what that use means.`;
}

/** Every ambiguous use the binder reports in `program`. */
function usesOf(program: Program): readonly AmbiguousUse[] {
  return memo(ambiguousUses, program, () => {
    const { bindings } = checkProgram(program);
    return [...program.modules.keys()].flatMap((module) =>
      bindings
        .diagnosticsOf(module)
        .filter(({ code }) => code === binderDiagnostics.ambiguousName.code)
        .map(({ span }) => ({
          module,
          text: textOf(programModule(program, module).tree.source, span),
        })),
    );
  });
}
