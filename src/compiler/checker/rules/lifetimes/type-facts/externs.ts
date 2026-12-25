/**
 * What the std's externs hold, keep and take (§5.5), which no code shows: `lifetimes`' `@Holds` and
 * `@UnboundedSize` on an extern struct, `@Keeps` and `@Takes` on a function, read here for every
 * reader, what a value holds (types/properties/value-walk.ts) among them. Where each may stand is
 * rules/annotations/'s.
 *
 * - `@Holds<X>` lists what a value holds as a tuple lists its elements: `X`'s elements, `()` none,
 *   or `X` alone where it is no tuple. Without it, a value holds its type arguments. Like a field's
 *   type, it names no instance of its own type that grows (§8.1), so every walk over what values
 *   hold meets finitely many types.
 * - `@Keeps` names parameters, each reported where it names none of the function's. Without it, a
 *   parameter taken by `&` keeps every other: writing through it may store any of them (§7.3).
 *   On a std function with a body it stands for the body, which calls code the analysis can't
 *   follow: the prelude's resolvers decide through the closures they hold, the case chain an
 *   `await` models (design.md §3), so their callers read them as natives.
 * - Both are read by parameter and type position, never by name, so a later phase reads what a
 *   call's arguments keep without spelling the names again.
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import type { Kept } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { CheckedAnnotation } from '../../../surface/declared/annotations/checked-annotation.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
import { argumentTaking } from '../../../types/type/functions/argument-taking.ts';
import type { NominalType, Type } from '../../../types/type/index.ts';
import { tupleElements } from '../../../types/type/tuples.ts';

type Reader = Pick<
  CheckerContext,
  | 'annotations'
  | 'moduleOf'
  | 'wellKnownEntity'
  | 'typeRules'
  | 'inputs'
  | 'report'
  | 'parametersOf'
>;

/**
 * What a value of the extern type `type` holds one level down: what its declaration's `@Holds`
 * names, at `type`'s arguments; its arguments without one.
 */
export function externHeldOf(checker: Reader, type: NominalType): readonly Type[] {
  const { declaration } = type.entity;
  if (declaration.kind !== 'ExternStructDeclaration') {
    return type.arguments;
  }
  const holds = checker.annotations.namedOn(declaration, wellKnown.holds)?.type.arguments[0];
  if (holds === undefined) {
    return type.arguments;
  }
  const substitution = substitutionFor(declaration.typeParameters, type.arguments);
  return (tupleElements(holds) ?? [holds]).map((held) =>
    substitute(held, substitution, checker.typeRules),
  );
}

/**
 * Whether values of `type` are unbounded nodes (`@UnboundedSize`, §5.5): an extern value struct
 * whose natives change it in place and whose width has no bound.
 */
export function isUnboundedSize(checker: Pick<Reader, 'annotations'>, type: NominalType): boolean {
  const { declaration } = type.entity;
  return (
    declaration.kind === 'ExternStructDeclaration' &&
    checker.annotations.namedOn(declaration, wellKnown.unboundedSize) !== undefined
  );
}

/**
 * Whether the function `declaration` claims to give what it removed from its arguments (`@Takes`,
 * §5.5): a removed value moves (proposal 25B, rule 5). Trusted as `@Keeps` is, on the std alone:
 * no body is checked against it.
 */
export function takes(
  checker: Pick<Reader, 'annotations'>,
  declaration: FunctionDeclaration,
): boolean {
  return checker.annotations.namedOn(declaration, wellKnown.takes) !== undefined;
}

/**
 * Whether `declaration` claims `@Sends`: it sends each function given plainly to another instance as
 * a copy (§17.1), so neither it nor what it gives holds any of the caller's.
 */
export function sends(
  checker: Pick<Reader, 'annotations'>,
  declaration: FunctionDeclaration,
): boolean {
  return checker.annotations.namedOn(declaration, wellKnown.sends) !== undefined;
}

/**
 * What each parameter of the extern function `declaration` comes to keep: its `@Keeps`, a name no
 * parameter has keeping nothing (`checkKeeps` reports it); without one, each `&` parameter keeps
 * every other its words let it keep, one taken by `&` or written `esc` (proposal 25B, rule 4): the
 * words say whether a parameter is kept, `@Keeps` where.
 */
export function keepsOf(checker: Reader, declaration: FunctionDeclaration): readonly Kept[] {
  const keeps = checker.annotations.namedOn(declaration, wellKnown.keeps);
  if (keeps === undefined) {
    const parameters = checker.parametersOf(declaration);
    const keepable = ({ passing }: (typeof parameters)[number]) =>
      argumentTaking(passing) !== 'read';
    const others = (position: number) =>
      parameters.flatMap((each, other) => (other === position || !keepable(each) ? [] : [other]));
    return parameters.flatMap(({ passing }, holder) =>
      passing.kind === 'reference' ? [{ holder, kept: others(holder) }] : [],
    );
  }
  const positions = positionsOf(checker, declaration);
  return keptNames(keeps).flatMap(([holderName, kept]) => {
    const holder = positions.get(holderName);
    const keptPositions = kept.flatMap((name) => positions.get(name) ?? []);
    return holder === undefined ? [] : [{ holder, kept: keptPositions }];
  });
}

/**
 * Reports each name the `@Keeps` of `declaration` gives that none of its parameters has, at each
 * String literal spelling it, or at the annotation where none does, its value computed from
 * constants.
 */
export function checkKeeps(checker: Reader, declaration: FunctionDeclaration): void {
  const keeps = checker.annotations.namedOn(declaration, wellKnown.keeps);
  if (keeps === undefined) {
    return;
  }
  const positions = positionsOf(checker, declaration);
  const named = keptNames(keeps).flatMap(([holder, kept]) => [holder, ...kept]);
  const module = checker.moduleOf(declaration);
  const spellings = nodesUnder(checker.inputs.treeOf(module), keeps.node.value);
  for (const name of new Set(named.filter((each) => !positions.has(each)))) {
    const spelled = spellings.filter(
      (node) => node.kind === 'StringLiteral' && node.value === name,
    );
    for (const { span } of spelled.length > 0 ? spelled : [keeps.node]) {
      checker.report(
        module,
        checkerDiagnostics.keepsUnknownParameter(span, name, declaration.name.text),
      );
    }
  }
}

/**
 * Whether `declaration`'s callers read what it does off its declaration: a native, or `@Keeps`'s.
 */
export function summarizedByDeclaration(
  checker: Pick<Reader, 'annotations'>,
  declaration: FunctionDeclaration,
): boolean {
  return (
    declaration.isExtern || checker.annotations.namedOn(declaration, wellKnown.keeps) !== undefined
  );
}

/** The position of each of `declaration`'s parameters, by its name. */
function positionsOf(checker: Reader, declaration: FunctionDeclaration): Map<string, number> {
  const parameters = checker.parametersOf(declaration);
  return new Map(
    parameters.flatMap(({ node }, position) =>
      node.name === undefined ? [] : [[node.name.text, position] as const],
    ),
  );
}

/** The names a `@Keeps` lists: each holder's, with the names of what it keeps. */
function keptNames(keeps: CheckedAnnotation): readonly (readonly [string, readonly string[]])[] {
  const [into] = keeps.form.kind === 'struct' ? keeps.form.fields : [];
  if (into?.kind !== 'map') {
    return [];
  }
  return into.entries.flatMap(([key, value]) => {
    const names = value.kind === 'array' ? value.elements.flatMap(textOf) : [];
    return textOf(key).map((holder) => [holder, names] as const);
  });
}

function textOf(form: CheckedAnnotation['form']): readonly string[] {
  return form.kind === 'primitive' && typeof form.value === 'string' ? [form.value] : [];
}
