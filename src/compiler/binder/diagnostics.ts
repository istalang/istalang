/**
 * Diagnostics of binding names, codes 4000–4999 (§4.2, §5.2, §6.1, §7.1, §11.3, §13.1, §16, §18).
 *
 * A name that resolves to nothing gets the most specific explanation the binder can give: it was
 * declared later in its block, in a block that has ended, or on one side of an `or`. Only when none
 * applies is it plainly undeclared. Each points at the name as written.
 */

import { defineDiagnostics } from '../../foundation/diagnostics/catalog.ts';
import { testModuleSuffix } from '../../foundation/language/well-known/testing.ts';

const patternAdvice =
  "Qualify the intended constant or compare with '==' in a guard. Use a fresh name to bind (§11.3).";

export const binderDiagnostics = defineDiagnostics('binder', {
  undeclared: {
    code: 4000,
    message: (name: string) => `'${name}' is not declared.`,
  },
  lowercasePrimitive: {
    code: 4020,
    message: (name: string, primitive: string) =>
      `'${name}' is not declared; type names are PascalCase, so did you mean '${primitive}'?`,
  },
  assignmentToUndeclared: {
    code: 4001,
    message: (name: string) => `'${name}' is not declared; declare it with 'let' first.`,
  },
  usedBeforeDeclaration: {
    code: 4002,
    message: (name: string) => `'${name}' is used before its declaration.`,
  },
  blockEnded: {
    code: 4003,
    message: (name: string) => `'${name}' was declared in a block that has ended.`,
  },
  boundUnderOr: {
    code: 4004,
    message: (name: string) =>
      `'${name}' is bound on one side of 'or', so it isn't known to have matched here.`,
  },
  duplicateDeclaration: {
    code: 4005,
    message: (name: string) => `'${name}' is already declared here.`,
  },
  duplicateImport: {
    code: 4006,
    message: (name: string) => `'${name}' is imported twice.`,
  },
  importClash: {
    code: 4007,
    message: (name: string) => `'${name}' is both imported and declared in this module.`,
  },
  preludeClash: {
    code: 4008,
    message: (name: string) => `'${name}' is already a prelude name.`,
  },
  missingExport: {
    code: 4009,
    message: (module: string, name: string) => `Module '${module}' exports no '${name}'.`,
  },
  privateExport: {
    code: 4010,
    message: (module: string, name: string) =>
      `'${name}' is private to module '${module}': names starting with '_' aren't exported.`,
  },
  missingVariant: {
    code: 4011,
    message: (enumName: string, name: string) => `Enum '${enumName}' has no variant '${name}'.`,
  },
  typeNameConvention: {
    code: 4012,
    message: (name: string) => `Type names are PascalCase: '${name}'.`,
  },
  builtInTypeName: {
    code: 4019,
    message: (name: string) =>
      `'${name}' names a built-in type, so nothing else can be declared with it.`,
  },
  valueNameConvention: {
    code: 4013,
    message: (name: string, convention: 'value' | 'function') =>
      convention === 'function'
        ? `Expected a camelCase function name or one of the operator names (§5.2), found '${name}'.`
        : `Expected a camelCase value or field name, found '${name}'.`,
  },
  unnamedRead: {
    code: 4014,
    message: () => `'_' holds a value without a name, so it can't be read.`,
  },
  testImport: {
    code: 4015,
    message: (module: string) =>
      `Only a test module, a file ending in '${testModuleSuffix}', may import '${module}'.`,
  },
  qualifiesNothing: {
    code: 4018,
    message: (name: string) =>
      `'${name}' is no module's namespace or enum, so no name follows its '.'.`,
  },
  negatedPatternBinds: {
    code: 4026,
    message: (name: string) =>
      `'is not' binds nothing, so its pattern can't bind '${name}'. Test with 'is' to bind it (§11.3).`,
  },
  patternHidesConstant: {
    code: 4025,
    message: (name: string) => `The pattern would bind over constant '${name}'. ${patternAdvice}`,
  },
  conflictingExports: {
    code: 4023,
    message: (name: string) => `Conflicting declarations are exported as '${name}'.`,
  },
  reexportNamespace: {
    code: 4024,
    message: () => 'A re-export lists names or a bare star.',
  },
  ambiguousName: {
    code: 4022,
    message: (name: string, use?: 'pattern') =>
      `'${name}' is ambiguous here: a '*' import gives it, and so does another import, a declaration or the prelude (§13.1).${use === 'pattern' ? ` ${patternAdvice}` : ''}`,
  },
  internalImport: {
    code: 4027,
    message: (module: string, owner: string) =>
      `'${module}' is internal to its package, ${owner}: only that package's modules may import it (§13.1).`,
  },
  reservedName: {
    code: 4028,
    message: (name: string) =>
      `'${name}' is reserved: a named function reading it takes it as a parameter (§6.1), so nothing else may be named so.`,
  },
  callerOutsideFunction: {
    code: 4029,
    message: (name: string) =>
      `'${name}' is read only in a named function's body, which then takes it as a parameter (§6.1); a constant or a field's default has none.`,
  },
  transientReads: {
    code: 4021,
    message: (name: string) =>
      `A transient's initializer runs at the outermost call alone, so it can't read '${name}', a variable of its function (§7.1).`,
  },
});
