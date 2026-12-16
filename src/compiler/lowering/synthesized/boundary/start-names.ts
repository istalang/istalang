/**
 * What a host's names for starts name (`ista build --start`, §17.3), each written as a key or as a
 * function is named, qualified by its module or not, `Type.name` for a static, and followed by type
 * arguments where it names a generic function's instance: `--start 'wrap<Int>'`.
 *
 * - A name without type arguments names every start of a whole build whose key it is, or whose
 *   declaration it names (`namesDeclaration`), every overload; and every generic function it names,
 *   at the instance the checker closes it to with none written.
 * - A name with type arguments names every function its name names, at the instance they give.
 * - Closing an instance is the checker's (`Checker.startInstance`): its type arguments read at the
 *   entry module's top level, the rest settled as live code's call settles them. One closed to what
 *   no host may start (a reference parameter, a type no codec reads) is no start of the name; one
 *   the checker refuses gives the name the checker's reasons.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import { ownItems } from '../../../program/modules.ts';
import { declaredStartShapeOf } from '../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { Lowering } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { startDeclarationOf } from '../../tables/entries.ts';
import { namesDeclaration } from '../../tables/keys/names.ts';
import { type Startable, startableOf } from './starts.ts';

/** A name a host gives for a start, as the build reads it (the banner). */
export interface WrittenStartName {
  /** As the host wrote it. */
  readonly text: string;
  /** Its key, or its function's name, before any type arguments. */
  readonly name: string;
  /** The type arguments written after it, parsed apart; undefined when it writes none. */
  readonly typeArguments: readonly TypeNode[] | undefined;
}

/** The names a host gives its starts, read at the top level of the program's `entry` module. */
export interface StartNames {
  readonly entry: ModuleId;
  readonly written: readonly WrittenStartName[];
}

/**
 * Starts of different functions one key names, which no host could tell apart (§17.3): a static
 * function, `/pkg/views.Approval.render(…)`, and a function `render` of a module whose path ends in
 * `.Approval`. Each function is named by its qualified name.
 */
export interface StartClash {
  readonly key: string;
  readonly functions: readonly string[];
}

/** A name naming no start, with the checker's reasons where it gave any. */
export interface UnnamedStart {
  readonly text: string;
  readonly reasons: readonly string[];
}

/** What one name names: its starts, and when it names none, the checker's reasons, if any. */
export interface NamedStarts {
  readonly startables: readonly Startable[];
  readonly reasons: readonly string[];
}

/** What `written` names, given `every` start of a whole build and the program's `entry` module. */
export function startsNamed(
  lowering: Lowering,
  { entry, every }: { readonly entry: ModuleId; readonly every: readonly Startable[] },
  written: WrittenStartName,
): NamedStarts {
  const { checker } = lowering;
  const { name, typeArguments } = written;
  const whole =
    typeArguments === undefined
      ? every.filter((startable) => namesStart(checker, name, startable))
      : [];
  const closings = instantiable(checker)
    .filter(
      (declaration) =>
        (typeArguments !== undefined || declaredStartShapeOf(declaration).isGeneric) &&
        namesDeclaration(checker, name, declaration),
    )
    .map((declaration) =>
      checker.startInstance({ module: entry, declaration, typeArguments: typeArguments ?? [] }),
    );
  const instances = closings.flatMap((closing) => {
    const startable =
      closing.kind === 'instance'
        ? startableOf(lowering, { kind: 'instance', instance: closing.instance })
        : undefined;
    return startable === undefined ? [] : [startable];
  });
  const reasons = closings.flatMap((closing) =>
    closing.kind === 'refused' ? closing.diagnostics.map(({ message }) => message) : [],
  );
  return { startables: [...whole, ...instances], reasons };
}

/** The functions of the program's own modules with a body: those a host may name an instance of. */
function instantiable(checker: LoweringChecker): readonly FunctionDeclaration[] {
  return ownItems(checker.program).flatMap((item) =>
    item.kind === 'FunctionDeclaration' && declaredStartShapeOf(item).hasBody ? [item] : [],
  );
}

/**
 * Whether `name` names `startable`, as a person names one: by its key, or as its declaration is
 * named (`namesDeclaration`), so a name without its parameters names every overload.
 */
function namesStart(checker: LoweringChecker, name: string, startable: Startable): boolean {
  return (
    name === startable.key || namesDeclaration(checker, name, startDeclarationOf(startable.target))
  );
}
