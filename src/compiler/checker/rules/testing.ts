/**
 * What the testing module asks of the code using it (§18), checked where that code is written.
 *
 * - Suite functions: what `@Suite` asks of the function it marks. The runner calls a suite function
 *   again in every test's instance and finds the test by its position, so the function must build
 *   the same list each time: an `fn` or `ista fn`, which the runner, ista code, may call, not
 *   async, taking nothing and returning `Array<Test>`, whose own
 *   body calls no extern and touches no handle (types/properties/handles.ts). A value of those can
 *   only come from a call or a `new`, since a constant can't hold one, so those are what is
 *   checked. The functions it calls and the tests it builds run elsewhere or later, so only its own
 *   body is; the runner checks each test's title at its position as it runs it.
 * - The testing module's calls whose arguments its signatures can't constrain: a mock's target must
 *   name a function, since a lambda or a variable has no identity to replace, nor a variant, built
 *   where it is called (§5.3), and is never made async to fit (§6.4), since the function made
 *   async would be another. It is named at a type taking every parameter: a mock replaces the
 *   function once its defaults are filled, so its replacement is given them all, and one written
 *   for a type leaving defaults out would take arguments it doesn't expect. The type `handle`
 *   makes a value of must be a host type. Each is checked over the calls a body resolved. A mock's
 *   target is also the one place a `dispose` may be named (rules/disposal/disposal.ts), so the
 *   targets are what checking gives back.
 */

import { languageModules, wellKnown } from '../../../foundation/language/well-known/index.ts';
import { testingFunctions } from '../../../foundation/language/well-known/testing.ts';
import { sameMembers } from '../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { constructedVariant, functionsOf } from '../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import { argumentValue } from '../../syntax/expressions/calls/arguments.ts';
import type { Call } from '../../syntax/expressions/calls/index.ts';
import type { Expression } from '../../syntax/expressions/index.ts';
import { unparenthesized } from '../../syntax/expressions/index.ts';
import { awaits } from '../../syntax/tokens/words/qualifiers.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { BodyContext } from '../contexts/body/body-context.ts';
import type { CheckerContext } from '../contexts/context.ts';
import { checkerDiagnostics } from '../diagnostics/index.ts';
import type { CheckedBody } from '../surface/body/checked-body.ts';
import { childrenRunning } from '../surface/body/sugars.ts';
import { passesAll } from '../surface/calls/call-bindings.ts';
import type { FunctionNaming, ResolvedSite } from '../surface/calls/call-sites.ts';
import type { FunctionCall, ResolvedCall } from '../surface/calls/resolved-call.ts';
import { callSubstitution } from '../surface/calls/witness-closing.ts';
import { isHostType } from '../surface/declared/host-externs.ts';
import { sameNormalForm } from '../types/identity/identity.ts';
import { kindOfFunction } from '../types/marks/function-kinds.ts';
import { kindAdmits } from '../types/marks/marks.ts';
import { substitute } from '../types/parts/substitution.ts';
import { isHandleType } from '../types/properties/handles.ts';
import { typeText } from '../types/text/type-text.ts';
import { kindType } from '../types/type/functions/code-kinds.ts';
import type { Type } from '../types/type/index.ts';
import { arrayElement } from '../types/type/well-known.ts';

/**
 * Checks each of `calls`, a body's, that calls `mock` or `handle`; where the mocks' targets are
 * recorded.
 */
export function checkTestingCalls(
  context: BodyContext,
  calls: Iterable<readonly [ResolvedSite, ResolvedCall]>,
): ReadonlySet<NodeOf<string>> {
  const { checker } = context;
  const mocks = checker.languageFunctions(languageModules.testing, testingFunctions.mock);
  const [handle] = checker.languageFunctions(languageModules.testing, testingFunctions.handle);
  const targets = new Set<NodeOf<string>>();
  for (const [site, call] of calls) {
    if (isWrittenCall(site) && call.kind === 'function') {
      if (mocks.includes(call.function)) {
        const target = checkTarget(context, site, call);
        if (target !== undefined) {
          targets.add(target);
        }
      } else if (call.function === handle) {
        checkHandle(context, site, call.typeArguments[0]);
      }
    }
  }
  return targets;
}

/**
 * What the mock `site` makes is given as its target, `mock`'s first parameter as its binding
 * passes it: the argument, its value, and the naming of a function it is, if it is one.
 */
function writtenTarget(site: Call, mock: FunctionCall) {
  const [source] = mock.binding;
  const argument = source?.kind === 'argument' ? site.arguments[source.index] : undefined;
  const target = argument === undefined ? undefined : unparenthesized(argumentValue(argument));
  const recorded = target === undefined ? undefined : namingOf(target);
  return { argument, target, recorded };
}

/** `mockedFunctions` over `checker`'s entries: one entry, computed once per revision. */
export function mockedFunctionsQuery(
  checker: Parameters<typeof mockedFunctions>[0] & Pick<CheckerContext, 'entries'>,
): CheckerContext['mockedFunctions'] {
  const table = checker.entries.table({
    name: 'mocked functions',
    compute: () => mockedFunctions(checker),
    equal: sameMembers,
  });
  return () => table.get(undefined);
}

/**
 * The functions the program's test modules mock (§18). A mock binds a function-table entry's slot,
 * so an instance of one stays its own, never shared across types (rules/parametricity/).
 */
function mockedFunctions(
  checker: Pick<CheckerContext, 'inputs' | 'bodyOf' | 'defaultsOf' | 'languageFunctions'>,
): ReadonlySet<FunctionDeclaration> {
  const { inputs } = checker;
  const mocks = checker.languageFunctions(languageModules.testing, testingFunctions.mock);
  const testing = inputs.role(languageModules.testing);
  // Only a test module may import testing (§18), and only one running mocks anything: the testing
  // module's own code mocks only for it.
  const tests =
    testing === undefined
      ? []
      : inputs.modules().filter((module) => inputs.importedBy(module).includes(testing));
  const mocking = testing === undefined || tests.length === 0 ? [] : [testing, ...tests];
  const bodies = mocking
    .flatMap((module) => functionsOf({ items: inputs.itemsOf(module) }))
    .flatMap((declaration) => [checker.bodyOf(declaration), checker.defaultsOf(declaration)]);
  const mocked = bodies.flatMap((body) =>
    (body?.madeCalls() ?? []).flatMap(({ kind, site, call }) => {
      if (kind !== 'call' || call.kind !== 'function' || !mocks.includes(call.function)) {
        return [];
      }
      const { recorded } = isWrittenCall(site) ? writtenTarget(site, call) : {};
      const named = recorded === undefined ? undefined : body?.functionValues.get(recorded);
      return named?.kind === 'function' ? [named.function] : [];
    }),
  );
  return new Set(mocked);
}

/** `target`, where it may name a function as a value (§6.4). */
function namingOf(target: Expression): FunctionNaming | undefined {
  switch (target.kind) {
    case 'Identifier':
    case 'MemberAccess':
    case 'TypeApplication':
      return target;
    default:
      return undefined;
  }
}

/**
 * Where the target of the mock `site` makes, `mock`'s first parameter as its binding passes it,
 * is recorded, if it names a function the mock keeps as it is; else reports why it doesn't.
 */
function checkTarget(
  context: BodyContext,
  site: Call,
  mock: FunctionCall,
): FunctionNaming | undefined {
  const { argument, target, recorded } = writtenTarget(site, mock);
  const named = recorded === undefined ? undefined : context.calls.valueOf(recorded);
  const names = named?.kind === 'function' && constructedVariant(named.function) === undefined;
  if (target === undefined || recorded === undefined || !names) {
    context.report(checkerDiagnostics.mockTarget((argument ?? site).span));
    return undefined;
  }
  if (!passesAll(named.binding)) {
    context.report(checkerDiagnostics.mockLeavesDefaults(target.span, named.function.name.text));
    return undefined;
  }
  const [taken] = context.checker.parametersOf(mock.function);
  const expected =
    taken === undefined
      ? undefined
      : substitute(taken.type, callSubstitution(mock), context.checker.typeRules);
  const fit =
    expected === undefined ? undefined : context.checker.fitOf(context.typeOf(target), expected);
  if (fit?.conversion.kind === 'async') {
    context.report(checkerDiagnostics.mockMadeAsync(site.span));
    return undefined;
  }
  return recorded;
}

/** `handle` makes a value of `made`, which must be a host type. */
function checkHandle(context: BodyContext, site: Call, made: Type | undefined): void {
  if (made !== undefined && made.kind !== 'error' && !isHostType(context.checker, made)) {
    context.report(checkerDiagnostics.handleOfNonExtern(site.span, typeText(made)));
  }
}

/** Whether `site` is a call written as one, `f(…)`, rather than an operator's or a name's. */
function isWrittenCall(site: NodeOf<string>): site is Call {
  return site.kind === 'Call';
}

/** The mark of the runner calling a suite in each test's instance (testing.ista `_list`). */
const istaMark = kindType('ista');

/** Checks the suite function `declaration` of `module`. */
export function checkSuite(
  checker: CheckerContext,
  module: ModuleId,
  declaration: FunctionDeclaration,
): void {
  const element = arrayElement(checker, checker.resultOf(declaration));
  const isSuiteResult =
    element?.kind === 'nominal' && element.entity === checker.wellKnownEntity(wellKnown.test);
  const plain =
    !(awaits(declaration.qualifiers) || declaration.isExtern) &&
    kindAdmits(istaMark, kindOfFunction(checker, declaration), sameNormalForm) &&
    declaration.typeParameters.length === 0 &&
    declaration.parameters.length === 0 &&
    isSuiteResult;
  if (!plain) {
    checker.report(module, checkerDiagnostics.suiteSignature(declaration.name.span));
    return;
  }
  const body = checker.bodyOf(declaration);
  const written = checker.inputs.bodyOf(module, declaration);
  if (written === undefined || body === undefined) {
    return;
  }
  const effectSites = new Set(
    body
      .madeCalls()
      .filter(
        ({ kind, call }) =>
          kind === 'call' &&
          (call.function.isExtern || isHandleType(checker.resultOf(call.function))),
      )
      .map(({ site }) => site),
  );
  const offending = firstEffect(effectSites, written, body.coreOf);
  if (offending !== undefined) {
    checker.report(module, checkerDiagnostics.suiteEffect(offending.span));
  }
}

/**
 * The first node of `node`'s own code, as checked (`coreOf`), that makes a shared struct or is one
 * of `effectSites`, the calls of the body that call an extern or give a handle.
 */
function firstEffect(
  effectSites: ReadonlySet<NodeOf<string>>,
  node: SyntaxNode,
  coreOf: CheckedBody['coreOf'],
): SyntaxNode | undefined {
  if (effectSites.has(node) || node.kind === 'NewStructLiteral') {
    return node;
  }
  for (const child of childrenRunning(node, coreOf)) {
    const found = firstEffect(effectSites, child, coreOf);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}
