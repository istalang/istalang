/**
 * A bare expression must handle a value of a type declared `@MustUse`, such as a Result, or a value
 * statically known to hold a disposable (§16). A wildcard explicitly acknowledges an ignored
 * failure. An owned variable may be dropped early
 * whenever its type could reach a disposable, including through a closure or an unconstrained T.
 * The flow rule in dropped.ts checks every path after that release. What a value holds one level
 * down is must-use's own fold over the value walk (`heldType`).
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import { localFunctionOf } from '../../../binder/entities/variables.ts';
import { isGenericDeclaration } from '../../../syntax/declarations/binders.ts';
import type { Drop } from '../../../syntax/statements/index.ts';
import { droppedName } from '../../../syntax/statements/readings.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { concerning, type DiagnosticSubject, subjectOf } from '../../contexts/diagnostic-about.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { guaranteedBy, holdingTypeOf } from '../../types/conditions/reading/guarantees.ts';
import {
  foldValue,
  type HeldReader,
  heldView,
  type ValueView,
} from '../../types/properties/value-walk.ts';
import { typeText } from '../../types/text/type-text.ts';
import { isDisposable } from '../../types/traits/derived/disposable.ts';
import { awaitedOf } from '../../types/type/functions/futures.ts';
import { type WordsTaken, wordsTakenBy } from '../../types/type/functions/words-taken.ts';
import { membersOf, type Type } from '../../types/type/index.ts';
import { neverType, unitType } from '../../types/type/primitives.ts';
import { knownKeys } from '../../types/type/type-rules.ts';
import { resultPartsOf } from '../../types/type/well-known.ts';

/** Reports the statement `node` when the value it discards, of `type`, must be used. */
export function checkDiscarded(context: BodyContext, node: NodeOf<string>, type: Type): void {
  checkUnused(context, node, type, (part) => declaredMustUse(context.checker, part));
}

/** Whether `part` is of a type declared `@MustUse` (§5.5). */
function declaredMustUse(checker: CheckerContext, part: Type): boolean {
  return (
    part.kind === 'nominal' &&
    isGenericDeclaration(part.entity.declaration) &&
    checker.annotations.carries(part.entity.declaration, 'mustUse')
  );
}

/**
 * A wildcard acknowledges an ignored Result while still requiring ownership of any known
 * disposable.
 */
export function checkExplicitDiscard(context: BodyContext, node: NodeOf<string>, type: Type): void {
  checkUnused(context, node, type, () => false);
}

function checkUnused(
  context: BodyContext,
  node: NodeOf<string>,
  given: Type,
  requiresHandling: (part: Type) => boolean,
): void {
  context.locals.settledFor([given], (solved) => {
    const type = solved(given);
    const { checker } = context;
    const needsOwner = (part: Type) => isDisposable(checker, part);
    const held = heldType(checker, type, (part) => requiresHandling(part) || needsOwner(part));
    if (held === undefined) {
      return;
    }
    const mayDiscard = requiresHandling(held) && heldType(checker, type, needsOwner) === undefined;
    const use = advice(context, type, held);
    const unused = checkerDiagnostics.unusedValue(node.span, typeText(type), use, mayDiscard);
    context.report(concerning(unused, { subject: subjectOfHeld(held) }));
  });
}

/** The declaration of `held`, a value that must be used, whose hint words why. */
function subjectOfHeld(held: Type): DiagnosticSubject | undefined {
  if (held.kind !== 'nominal') {
    return undefined;
  }
  const { declaration } = held.entity;
  return isGenericDeclaration(declaration) ? subjectOf(declaration, held.arguments) : undefined;
}

/**
 * Advice applies to the whole expression: a wrapper must be taken apart before its future or
 * Result.
 */
function advice({ checker }: BodyContext, type: Type, held: Type): string | undefined {
  if (awaitedOf(checker, held) !== undefined) {
    return type === held ? 'await it' : 'match it';
  }
  if (resultPartsOf(checker, held) !== undefined) {
    return type === held ? "match it, pass its Err on with '?'" : 'match it';
  }
  return undefined;
}

/** Early release (§16) requires an owned variable whose type may reach a disposable. */
export function checkDrop(context: BodyContext, node: Drop): Type {
  const name = droppedName(node);
  const entity = name === undefined ? undefined : context.entityOf(name);
  const read = context.expression(node.value);
  // A drop releases the variable whole, as declared, whatever narrowing knows of what it holds.
  const type = context.narrowing.narrowedFrom(node.value) ?? read;
  context.narrowing.passWhole(node.value);
  if (name !== undefined && entity?.kind === 'variable') {
    const reason = undroppable(context, entity, type);
    if (reason === undefined) {
      context.locals.settledFor([type], (solved) => {
        const owned = solved(type);
        if (owned.kind !== 'error' && !context.checker.reachesDisposable(owned)) {
          context.report(
            checkerDiagnostics.notDroppable(
              name.span,
              name.text,
              `its type ${typeText(owned)} cannot hold a disposable`,
            ),
          );
        }
      });
    } else {
      context.report(checkerDiagnostics.notDroppable(name.span, name.text, reason));
    }
  } else if (type.kind !== 'error') {
    context.report(checkerDiagnostics.dropNeedsVariable(node.value.span));
  }
  return unitType;
}

/** Why `drop` can't release the variable `entity`, of `type`; undefined when it can. */
function undroppable(context: BodyContext, entity: VariableEntity, type: Type): string | undefined {
  if (localFunctionOf(entity) !== undefined) {
    return 'it names a function';
  }
  if (context.checker.bindings.isTopLevel(entity)) {
    return 'it is declared at the top level';
  }
  if (context.functions.current.captures.has(entity.name)) {
    return 'it is captured, so the closure holds it';
  }
  const passing = context.variables.passingOf(entity);
  if (passing?.kind === 'reference') {
    return "it is a reference parameter, whose value is its caller's";
  }
  if (passing !== undefined && !passing.mut && !passing.esc) {
    return `it is a plain parameter, whose value the call holds${owning[wordsTakenBy(type)](type)}`;
  }
  if (entity.owner.kind === 'VariableDeclaration' && entity.owner.isTransient) {
    return 'it is transient, so the calls it is nested in share it';
  }
  return undefined;
}

/**
 * What makes a plain parameter of a type hold its value, so `drop` releases it (§6.1): the words
 * its type takes, and none for a type taking none, where a word would be the next error (5185).
 */
const owning: Record<WordsTaken, (type: Type) => string> = {
  both: () => ": write 'mut' or 'esc' to own it",
  esc: () => ": write 'esc' to own it",
  none: (type) => `, and ${typeText(type)} takes no word to own it by`,
};

/**
 * The first known stored part matching `picks`, including `type` itself and fields its bounds
 * guarantee.
 */
export function heldType(
  reader: HeldReader & Pick<CheckerContext, 'typeRules'>,
  type: Type,
  picks: (part: Type) => boolean,
): Type | undefined {
  const rules = reader.typeRules;
  const view: ValueView = {
    ...heldView(reader),
    // A literal row key establishes a stored field, and a value within a type is a value of it.
    // Other keys and trait getters promise no storage.
    boundedParts: (part) => {
      const holding = holdingTypeOf(guaranteedBy(rules.knownBoundsOf(part)));
      return [
        ...membersOf(knownKeys(rules.keysOf(part)) ?? neverType).flatMap((key) =>
          key.kind === 'literal' ? (rules.fieldType(part, key) ?? []) : [],
        ),
        ...(holding === undefined ? [] : [holding]),
      ];
    },
  };
  return foldValue<Type | undefined>(view, type, {
    again: () => undefined,
    own: (part) => (picks(part) ? part : undefined),
    join: (first, second) => first ?? second,
    settled: (found) => found !== undefined,
  });
}
