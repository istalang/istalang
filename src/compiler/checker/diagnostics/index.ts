/**
 * Diagnostics of checking types, codes 5000–5999 (§2–§11): one catalog. The codes every feature
 * shares (5000–5059) are here; a feature keeps its blocks of codes in a part beside this one, named
 * for the feature.
 *
 * Messages name types the way source writes them (types/text/type-text.ts), so the caller passes
 * text. A diagnostic about a value points at the expression that has it; one about a declaration
 * points at its name.
 */

import { defineDiagnostics } from '../../../foundation/diagnostics/catalog.ts';
import { boundaryTemplates } from './boundary.ts';
import { callTemplates } from './calls.ts';
import { choosingTemplates } from './choosing.ts';
import { closureTemplates } from './closures.ts';
import { collectionTemplates } from './collections.ts';
import { concurrencyTemplates } from './concurrency.ts';
import { conditionTemplates } from './conditions.ts';
import { copyTemplates } from './copies.ts';
import { headClauseTemplates } from './head-clauses.ts';
import { cycleTemplates, lifetimeTemplates } from './lifetimes.ts';
import { packTemplates } from './packs.ts';
import { patternTemplates } from './patterns.ts';
import { requirementTemplates } from './requirements.ts';
import { structKeyTemplates } from './struct-keys.ts';
import { traitObjectTemplates } from './trait-objects.ts';
import { typeMatchTemplates } from './type-matches.ts';
import { importAdvice, type MemberImport, valueTemplates } from './values.ts';
import { varianceTemplates } from './variance.ts';
import { wordTemplates } from './words.ts';

export const checkerDiagnostics = defineDiagnostics('checker', {
  typeMismatch: {
    code: 5001,
    message: (expected: string, found: string) => `Expected ${expected}, found ${found}.`,
  },
  noMatchingOverload: {
    code: 5002,
    message: (name: string, argumentTypes: string, givenUnion = false) =>
      givenUnion
        ? `No '${name}' takes (${argumentTypes}), and no trait visible here that the union meets requires it; take the union apart with 'match' to call its members' own (§8.2).`
        : `No '${name}' takes (${argumentTypes}).`,
  },
  ambiguousCall: {
    code: 5003,
    message: (name: string, argumentTypes: string) =>
      `Several '${name}' take (${argumentTypes}); give the types explicitly.`,
  },
  argumentCount: {
    code: 5004,
    message: (name: string, expected: number, found: number, atLeast: boolean) =>
      `'${name}' takes ${atLeast ? 'at least ' : ''}${expected} argument${expected === 1 ? '' : 's'}, found ${found}.`,
  },
  branchTypes: {
    code: 5005,
    message: (first: string, other: string) =>
      `Every branch must agree on one type: this one is ${other}, the others ${first}.`,
  },
  ifWithoutElse: {
    code: 5006,
    message: (found: string) => `An 'if' without 'else' must have type Unit, not ${found}.`,
  },
  recursiveReturnType: {
    code: 5007,
    message: (name: string) => `'${name}' is recursive, so it needs a declared return type.`,
  },
  constReassigned: {
    code: 5008,
    message: (name: string, immutable: string) =>
      `'${name}' is ${immutable} and can't be reassigned.`,
  },
  letNeverReassigned: {
    code: 5009,
    severity: 'warning',
    message: (name: string, othersChange: boolean) =>
      othersChange
        ? `'${name}' is never reassigned; declare it with 'const', apart from the names that change.`
        : `'${name}' is never reassigned; declare it with 'const'.`,
  },
  notCallable: {
    code: 5010,
    message: (name: string) => `'${name}' can't be called.`,
  },
  notValue: {
    code: 5011,
    message: (name: string) => `'${name}' is not a value.`,
  },
  notStruct: {
    code: 5012,
    message: (name: string) => `'${name}' is not a struct.`,
  },
  privateField: {
    code: 5031,
    message: (field: string) => `Field '${field}' is private to its declaring module.`,
  },
  unknownField: {
    code: 5013,
    message: (type: string, field: string, giving?: MemberImport) =>
      `${type} has no field '${field}'${giving === undefined ? '.' : importAdvice(giving)}`,
  },
  missingField: {
    code: 5014,
    message: (type: string, field: string) => `${type} needs a value for '${field}'.`,
  },
  repeatedField: {
    code: 5015,
    message: (field: string) => `'${field}' is given twice.`,
  },
  spreadNotStruct: {
    code: 5033,
    message: (type: string) =>
      `A struct spreads the fields of a struct type, and ${type} is none: a struct declaration's, not shared or extern, an anonymous struct type, or a type parameter whose condition holds a shape (§5.2).`,
  },
  sharedSpread: {
    code: 5034,
    message: () =>
      "A shared struct spreads no fields ('...S'): hold the struct in a field of its value (§5.2, §5.4).",
  },
  spreadDefault: {
    code: 5036,
    message: (field: string) =>
      `A struct spreading a type's fields gives its own no defaults, so '${field}' is given by every literal (§5.2).`,
  },
  spreadFieldClash: {
    code: 5035,
    message: (type: string, field: string) =>
      `${type} spreads a field '${field}' of its own: a struct's fields and its spread's have different names (§5.2).`,
  },
  operatorTypes: {
    code: 5016,
    message: (operator: string, operands: readonly string[]) =>
      `'${operator}' isn't defined for ${operands.join(' and ')}.`,
  },
  outsideLoop: {
    code: 5017,
    message: (keyword: string) => `'${keyword}' is only allowed inside a loop.`,
  },
  notAssignable: {
    code: 5018,
    message: () => 'Only a variable can be assigned here.',
  },
  notType: {
    code: 5019,
    message: (name: string) => `'${name}' is not a type.`,
  },
  typeArgumentCount: {
    code: 5020,
    message: (name: string, expected: number, found: number) =>
      `'${name}' takes ${expected} type argument${expected === 1 ? '' : 's'}, found ${found}.`,
  },
  awaitOutsideAsync: {
    code: 5022,
    message: () => "'await' is allowed only inside an async function.",
  },
  awaitNeedsFuture: {
    code: 5023,
    message: (found: string) =>
      `'await' waits on an awaitable, a type with an 'onAwait', not ${found}.`,
  },
  missingStdModule: {
    code: 5024,
    message: (name: string) =>
      `This needs the std module '${name}', which the program didn't load.`,
  },
  unusedValue: {
    code: 5025,
    message: (type: string, use: string | undefined, mayDiscard: boolean) =>
      `A ${type} must be used: ${use === undefined ? '' : `${use}, `}keep it in a variable, or ${mayDiscard ? "discard it explicitly with '_ ='" : "release an owning variable with 'drop'"}.`,
  },
  notConstant: {
    code: 5026,
    message: (computed: string) =>
      `A top-level const needs a value compile time computes: ${computed}.`,
  },
  typeofNoValue: {
    code: 5021,
    message: (name: string, values: string) =>
      `'typeof' names the type of a value a module declares: ${values}, then fields read on it (§5.2); '${name}' is none.`,
  },
  constantCycle: {
    code: 5027,
    message: (name: string) => `'${name}' is defined through itself.`,
  },
  transientPlace: {
    code: 5029,
    message: () =>
      "A 'transient let' stands at the top of a function's body, before its other statements (§7.1).",
  },
  transientTarget: {
    code: 5030,
    message: () => "A 'transient let' declares one name (§7.1).",
  },
  numericOutOfRange: {
    code: 5032,
    message: (target: string) => `This number cannot be represented exactly as ${target}.`,
  },
  ...packTemplates,
  ...copyTemplates,
  ...callTemplates,
  ...choosingTemplates,
  ...traitObjectTemplates,
  ...typeMatchTemplates,
  ...conditionTemplates,
  ...headClauseTemplates,
  ...structKeyTemplates,
  ...varianceTemplates,
  ...valueTemplates,
  ...requirementTemplates,
  ...collectionTemplates,
  ...patternTemplates,
  ...closureTemplates,
  ...concurrencyTemplates,
  ...lifetimeTemplates,
  ...cycleTemplates,
  ...boundaryTemplates,
  ...wordTemplates,
});
