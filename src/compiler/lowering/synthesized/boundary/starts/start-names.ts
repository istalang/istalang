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

import { namesDeclaration } from '../../../../checker/surface/qualified-names.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import {
  declaredStartShapeOf,
  declaresTypeParameters,
} from '../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { bodyOf } from '../../../../syntax/tree/index.ts';
import type { Lowering } from '../../../context.ts';
import type { LoweringChecker } from '../../../declared-types.ts';
import { startDeclarationOf } from '../../../tables/entries.ts';
import { readStartName } from './start-name-text.ts';
import { ownItemsIn, type Startable, startableOf } from './starts.ts';

/** The names a host gives its starts, read at the top level of the program's `entry` module. */
export interface StartNames {
  readonly entry: ModuleId;
  /** As a host writes them (start-name-text.ts). */
  readonly written: readonly string[];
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

/** What `text` names, given `every` start of a whole build and the program's `entry` module. */
export function startsNamed(
  lowering: Lowering,
  { entry, every }: { readonly entry: ModuleId; readonly every: readonly Startable[] },
  text: string,
): NamedStarts {
  const { checker } = lowering;
  // A key a build lists names its start as written, read no further: a lambda's place in a
  // constant may hold what a name never does (`byName["f<"]`).
  const listed = every.filter(({ key }) => key === text);
  if (listed.length > 0) {
    return { startables: listed, reasons: [] };
  }
  const read = readStartName(checker.program, text);
  if (read.kind === 'unread') {
    return { startables: [], reasons: read.reasons };
  }
  const { name, typeArguments, isKey } = read;
  const whole =
    typeArguments === undefined
      ? every.filter(
          ({ target }) => !isKey && namesDeclaration(checker, name, startDeclarationOf(target)),
        )
      : [];
  const closings =
    isKey && typeArguments === undefined
      ? []
      : instantiable(checker)
          .filter(
            (declaration) =>
              (typeArguments !== undefined || declaresTypeParameters(declaration)) &&
              namesDeclaration(checker, name, declaration),
          )
          .map((declaration) =>
            checker.startInstance({
              module: entry,
              declaration,
              typeArguments: typeArguments?.nodes ?? [],
              ...(isKey
                ? { form: 'key', qualified: typeArguments?.qualified ?? new Map() }
                : { form: 'name' }),
            }),
          );
  const instances = closings.flatMap((closing) => {
    const startable =
      closing.kind === 'instance'
        ? startableOf(lowering, { kind: 'instance', instance: closing.instance })
        : undefined;
    // A key names the one start keyed so, whatever its parameters say of the instance.
    return startable === undefined || (isKey && startable.key !== text) ? [] : [startable];
  });
  const reasons = closings.flatMap((closing) =>
    closing.kind === 'refused' ? closing.diagnostics.map(({ message }) => message) : [],
  );
  return { startables: [...whole, ...instances], reasons };
}

/** The functions of the program's own modules with a body: those a host may name an instance of. */
function instantiable(checker: LoweringChecker): readonly FunctionDeclaration[] {
  return ownItemsIn(checker.program).flatMap(({ item, tree }) =>
    item.kind === 'FunctionDeclaration' &&
    declaredStartShapeOf(item, (declaration) => bodyOf(tree, declaration)).hasBody
      ? [item]
      : [],
  );
}
