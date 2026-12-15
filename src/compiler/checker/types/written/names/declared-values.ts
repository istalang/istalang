/**
 * The types values have outside every body (§5.1, §17.2), and `typeof`, which names one in a type
 * (§5.2). A type written means the same wherever it stands, so `typeof` reads a value's declared
 * type, or the one inferred at its declaration, never one a body narrowed, and only of a value a
 * module declares: a constant of any kind, or a function neither generic nor overloaded, whose
 * type as a value is its whole function's (§6.4). A local's or a parameter's type is its body's to
 * say, so `typeof` refuses it. The names after the value read its fields, as `S[K]` does.
 */

import type { Entity } from '../../../../binder/entities/index.ts';
import type { VariableEntity } from '../../../../binder/entities/variables.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { TypeofType } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { kindOfFunction } from '../../marks/function-kinds.ts';
import { typeText } from '../../text/type-text.ts';
import { namedFunctionType } from '../../type/functions/function-types.ts';
import type { Type } from '../../type/index.ts';
import { literalType } from '../../type/literals.ts';
import { errorType } from '../../type/primitives.ts';
import { reportWritten, type Written } from '../written.ts';
import { namedPathOf } from './named-paths.ts';

/**
 * The type `variable`'s declaration gives it outside every body (§5.1, §17.2): an extern constant's
 * written type, or a top-level constant's computed one; undefined for a variable a body or a
 * signature declares, whose type is that body's to say. The one rule for both, whether a body
 * reads the variable or a tool asks for it (lookup/denotations/index.ts).
 */
export function declaredOutsideBodies(
  checker: CheckerContext,
  variable: VariableEntity,
): Type | undefined {
  const { owner } = variable;
  if (owner.kind === 'ExternConstantDeclaration') {
    return checker.resolveType(checker.moduleOf(owner), owner.type);
  }
  if (owner.kind === 'ContextConstantDeclaration') {
    return checker.contextConstants.typeOf(owner);
  }
  const module = checker.bindings.moduleOf(variable);
  return owner.kind === 'VariableDeclaration' && module !== undefined
    ? checker.constantNamed(module, variable.name)?.type
    : undefined;
}

/** The type `typeof(path)` names (the banner); the error type, reported, where it names none. */
export function typeofWritten(written: Written, { path }: TypeofType): Type {
  const { checker, module } = written;
  const { name, entity, members } = namedPathOf(checker.bindings, module, path);
  if (name === undefined || entity === undefined) {
    // An unbound name is the binder's to report.
    return errorType;
  }
  // A path of namespaces alone names a module, no value: its last name is reported.
  const value = valueTypeOf(checker, entity);
  if (value === undefined) {
    reportWritten(written, checkerDiagnostics.typeofNoValue(name.span, name.text, typeofValues));
    return errorType;
  }
  return fieldsRead(written, value, members);
}

/** The values `typeof` names, as a message lists them: what `valueTypeOf` takes. */
const typeofValues =
  'a constant, a context or extern constant, or a function neither generic nor overloaded';

/** The declared type of the value `entity` is, as `typeof` reads it; undefined for any other. */
function valueTypeOf(checker: CheckerContext, entity: Entity): Type | undefined {
  if (entity.kind === 'variable') {
    return declaredOutsideBodies(checker, entity);
  }
  const [only, ...others] = entity.kind === 'functions' ? entity.overloads : [];
  return only === undefined || others.length > 0 || only.typeParameters.length > 0
    ? undefined
    : wholeFunctionType(checker, only);
}

/**
 * A non-generic function's own type as a value, as a name checked as one with no expected type
 * gives it (§6.4): every parameter its own, of the code it runs, an alias's target's.
 */
function wholeFunctionType(checker: CheckerContext, declaration: FunctionDeclaration): Type {
  const runs = checker.functionAliasOf(declaration) ?? declaration;
  return namedFunctionType({
    mark: kindOfFunction(checker, runs),
    parameters: checker.parametersOf(runs),
    result: checker.resultOf(runs),
  });
}

/** `type`'s field each of `names` reads in turn, a missing one reported. */
function fieldsRead(written: Written, type: Type, names: readonly Identifier[]): Type {
  const { checker } = written;
  let read = type;
  for (const name of names) {
    const field = checker.typeRules.fieldType(read, literalType(name.text));
    if (field === undefined) {
      if (read.kind !== 'error') {
        reportWritten(
          written,
          checkerDiagnostics.unknownField(name.span, typeText(read), name.text),
        );
      }
      return errorType;
    }
    read = field;
  }
  return read;
}
