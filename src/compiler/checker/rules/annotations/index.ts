/**
 * Annotations (§5.5): struct values computed at compile time, attached to fields, functions,
 * struct declarations and statements. ProgramChecker composes this unit; each item's annotations are checked once, on
 * first demand: by its declaration's check, a body's statement, the boundary's forms or lowering.
 * What they are checked against depends on the item alone: a field's on its type as declared,
 * whatever instance of its struct asks, and an annotation's value is checked on its own.
 *
 * - An annotation is checked as a value of its own in its module, and computed as a top-level
 *   constant is (computation/), so the two can't disagree on what compile time
 *   computes. A value that isn't a struct is no annotation.
 * - What an annotation means decides where it may stand, and none on a shape's field, which has no
 *   declaration to carry one (§5.5): the json module's on fields (`@JsonSkip` only on a field
 *   whose type, as declared, has a default to read back as, which JSON forms decide,
 *   rules/boundary/json-forms.ts; `@JsonBigInt` only on an `Int`), `@Waypoint` on a statement that
 *   waits, `@Suite` on a function (rules/testing.ts says which), `lifetimes`' `@Holds` on an extern
 *   struct and `@Keeps` on an extern function, both of the std's only, since a host keeps no
 *   language values and other code shows what it holds (rules/lifetimes/externs.ts reads them), and
 *   any other struct on fields, functions and struct declarations, kept for tools. The same
 *   annotation twice on one item says nothing new, so it is an error.
 * - A field's and a function's annotations are carried by every instance's entry (lowering), and
 *   their values are computed once, so they name none of their declaration's type parameters; a
 *   struct declaration's, which no entry carries, may (`@Holds<T>`).
 * - Fields of one struct or variant that end up with the same JSON name are reported where they
 *   are declared, since the clash is in the declaration whether or not the type ever crosses.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { EntryTable } from '../../../../foundation/structures/entries/index.ts';
import { sameItems } from '../../../../foundation/structures/equality.ts';
import type { ModuleId } from '../../../program/program.ts';
import type {
  Declaration,
  Field,
  FunctionDeclaration,
} from '../../../syntax/declarations/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Annotatable, Annotation } from '../../../syntax/items.ts';
import type { Statement } from '../../../syntax/statements/index.ts';
import { nodesUnder } from '../../../syntax/tree/index.ts';
import type { Invalid, NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { AnnotationChecks, CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import {
  type AnnotationPlace,
  type CheckedAnnotation,
  canAnnotate,
  functionPlace,
  statementPlace,
} from '../../surface/checked-annotation.ts';
import type { CheckedBody } from '../../surface/checked-body.ts';
import { sameForm, typesIn } from '../../surface/constant-form.ts';
import { openKeysIn, sameNormalFormSpelled } from '../../types/parts/type-parts.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { FieldMember } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { declaredFieldOf, type FieldOwner } from '../../types/written/declared-fields.ts';
import { computeConstant, refusalOf } from '../computation/index.ts';
import { type Known, known, type Placed, placements, placeText } from './placements.ts';

/** What ProgramChecker gives the unit: how to check an annotation's value as a value of its own. */
interface AnnotationSeams {
  readonly checker: CheckerContext;
  readonly checkValue: (module: ModuleId, value: Expression) => CheckedBody;
}

export class Annotations implements AnnotationChecks {
  readonly #seams: AnnotationSeams;
  readonly #checked: EntryTable<
    CheckerNote,
    Annotatable & NodeOf<string>,
    readonly CheckedAnnotation[],
    { readonly module: ModuleId; readonly place: AnnotationPlace }
  >;
  readonly #bodies: EntryTable<CheckerNote, Annotation, CheckedBody, ModuleId>;

  constructor(seams: AnnotationSeams) {
    this.#seams = seams;
    this.#checked = seams.checker.entries.table({
      name: 'annotations',
      compute: (item, { module, place }) => this.#check(module, item, place),
      equal: sameItems(
        (first, second) =>
          first.node === second.node &&
          sameNormalFormSpelled(first.type, second.type) &&
          sameForm(first.form, second.form),
      ),
    });
    this.#bodies = seams.checker.entries.table({
      name: 'annotation bodies',
      compute: (annotation, module) => seams.checkValue(module, annotation.value),
    });
  }

  /** The annotations on `item` of `module`, standing at `place`, checked once. */
  of(
    module: ModuleId,
    item: Annotatable & NodeOf<string>,
    place: AnnotationPlace,
  ): readonly CheckedAnnotation[] {
    return this.#checked.get(item, { module, place });
  }

  bodyOf(module: ModuleId, annotation: Annotation): CheckedBody {
    return this.#bodies.get(annotation, module);
  }

  /** Which of the toolchain's own annotations `annotation` is; undefined for any other struct. */
  knownOf(annotation: CheckedAnnotation): Known | undefined {
    const { checker } = this.#seams;
    return (Object.keys(known) as Known[]).find((name) => {
      const entity = checker.wellKnownEntity(known[name]);
      return entity !== undefined && entity === annotation.type.entity;
    });
  }

  /**
   * The annotations on `field`, checked where it is declared, against its type there whatever
   * instance asks; none for one no field declares.
   */
  ofField(field: FieldMember): readonly CheckedAnnotation[] {
    const { declared } = field;
    return declared === undefined ? [] : this.of(declared.module, declared.node, { kind: 'field' });
  }

  /** The name a field has in JSON (§17.4): its `@JsonName`, or its own. */
  jsonNameOf(field: FieldMember): string {
    return this.#textOf(this.ofField(field), 'jsonName') ?? field.name;
  }

  /** The name `statement`'s `@Waypoint` gives where it waits (§18); undefined without one. */
  waypointOf(module: ModuleId, statement: Statement): string | undefined {
    return this.#textOf(this.of(module, statement, statementPlace(statement)), 'waypoint');
  }

  suiteTitleOf(module: ModuleId, declaration: FunctionDeclaration): string | undefined {
    return this.#functionText(module, declaration, 'suite');
  }

  checkWarnedUses(module: ModuleId): void {
    const { checker } = this.#seams;
    for (const note of checker.entries.notesReached()) {
      if (note.kind === 'annotatedUse' && note.module === module) {
        const { declaration } = note;
        const message = this.#functionText(checker.moduleOf(declaration), declaration, 'warn');
        if (message !== undefined) {
          checker.report(
            module,
            checkerDiagnostics.warnedFunction(note.span, declaration.name.text, message),
          );
        }
      }
    }
  }

  #functionText(
    module: ModuleId,
    declaration: FunctionDeclaration,
    name: 'suite' | 'warn',
  ): string | undefined {
    return this.#textOf(this.of(module, declaration, functionPlace(declaration)), name);
  }

  /** The one string field of the annotation `name` among `annotations`, if it is there. */
  #textOf(annotations: readonly CheckedAnnotation[], name: Known): string | undefined {
    const found = annotations.find((annotation) => this.knownOf(annotation) === name);
    const text = found?.form.kind === 'struct' ? found.form.fields[0] : undefined;
    return text?.kind === 'primitive' && typeof text.value === 'string' ? text.value : undefined;
  }

  /** Whether a field carries the toolchain's annotation `name`. */
  fieldHas(field: FieldMember, name: Known): boolean {
    return this.#knownOn(field, name) !== undefined;
  }

  checkFields(fields: readonly FieldMember[]): void {
    const names = new Set<string>();
    for (const field of fields) {
      this.ofField(field);
      const name = this.jsonNameOf(field);
      const { declared } = field;
      if (names.has(name) && declared !== undefined) {
        this.#seams.checker.report(
          declared.module,
          checkerDiagnostics.jsonNameClash(declared.node.name.span, name),
        );
      }
      names.add(name);
    }
  }

  #knownOn(field: FieldMember, name: Known): CheckedAnnotation | undefined {
    return this.ofField(field).find((annotation) => this.knownOf(annotation) === name);
  }

  #check(
    module: ModuleId,
    item: Annotatable & NodeOf<string>,
    place: AnnotationPlace,
  ): readonly CheckedAnnotation[] {
    const found: CheckedAnnotation[] = [];
    const placed = place.kind === 'field' ? this.#fieldPlace(module, item) : place;
    if (placed === undefined) {
      return found;
    }
    for (const node of item.annotations ?? []) {
      const annotation = this.#value(module, node);
      const problem =
        annotation === undefined ? undefined : this.#problem(annotation, found, placed, module);
      if (problem !== undefined) {
        this.#seams.checker.report(module, problem);
      } else if (annotation !== undefined) {
        found.push(annotation);
      }
    }
    return found;
  }

  /**
   * Where the field `node` of `module` stands: in a struct, a variant or a trait, with the type it
   * is declared with there; undefined in a shape, whose field takes no annotation, as resolving
   * its type reported (§5.5). Its owner is found among the module's items, which checking reads,
   * not by walking its tree, and its type is read here, in the entry of its annotations, so the
   * entry depends on both.
   */
  #fieldPlace(module: ModuleId, node: NodeOf<string>): Placed | undefined {
    const { checker } = this.#seams;
    const owner = checker.inputs.itemsOf(module).find((item) => declaresField(item, node));
    if (owner === undefined) {
      return undefined;
    }
    const field = declaredFieldOf(checker, module, owner, node as Field);
    return { kind: 'field', type: field?.declared?.type ?? errorType };
  }

  /**
   * Why `annotation` doesn't belong at `place`, in a std module or not, after those `found` there
   * already.
   */
  #problem(
    annotation: CheckedAnnotation,
    found: readonly CheckedAnnotation[],
    place: Placed,
    module: ModuleId,
  ): Diagnostic<AnchoredSpan> | undefined {
    const { node, type } = annotation;
    const name = type.entity.declaration.name.text;
    if (found.some((earlier) => earlier.type.entity === type.entity)) {
      return checkerDiagnostics.repeatedAnnotation(node.span, name);
    }
    const means = placements[this.knownOf(annotation) ?? 'any'];
    const { json } = this.#seams.checker;
    const misplaced = means(place, {
      isDefault: (held) => held.kind === 'error' || json.skippedDefaultOf(held) !== undefined,
      isStd: this.#seams.checker.isStd(module),
    });
    if (misplaced === 'elsewhere') {
      return checkerDiagnostics.misplacedAnnotation(node.span, name, placeText(place));
    }
    if (misplaced !== undefined) {
      return misplaced(node.span);
    }
    const isInstances = place.kind === 'field' || place.kind === 'function';
    return isInstances && instanceDependent(this.#seams.checker, module, annotation)
      ? checkerDiagnostics.annotationOfInstances(node.span, name, placeText(place))
      : undefined;
  }

  /** `node`'s value as an annotation; undefined after reporting why it isn't one. */
  #value(module: ModuleId, node: Annotation): CheckedAnnotation | undefined {
    const { checker } = this.#seams;
    const checked = this.bodyOf(module, node);
    const type = checked.result;
    if (type.kind === 'error') {
      return undefined;
    }
    if (type.kind !== 'nominal' || !canAnnotate(type.entity)) {
      checker.report(module, checkerDiagnostics.notAnnotation(node.value.span, typeText(type)));
      return undefined;
    }
    const outcome = computeConstant(node.value, {
      checker,
      owner: { kind: 'annotation', module, annotation: node },
      body: checked,
      module,
      valueNamed: (name) => checker.constantNamed(module, name),
    });
    if (outcome.kind === 'refused') {
      checker.report(module, refusalOf(outcome, checkerDiagnostics.annotationNotConstant));
    }
    return outcome.kind === 'computed' ? { node, type, form: outcome.form } : undefined;
  }
}

/**
 * A field or function annotation is shared by all its instances. A callback can mention a
 * declaration parameter only inside its code, even when its signature is already concrete.
 */
function instanceDependent(
  checker: CheckerContext,
  module: ModuleId,
  annotation: CheckedAnnotation,
): boolean {
  if (typesIn(annotation.form).some((part) => openKeysIn(part).length > 0)) {
    return true;
  }
  // A type test such as `1 is T` can read T without making any value or call of type T.
  // Inspect bound references in the deferred code, ignoring parameters it declares itself.
  const nodes = nodesUnder(checker.inputs.treeOf(module), annotation.node);
  if (!nodes.some((node) => node.kind === 'Lambda')) {
    return false;
  }
  const declaredHere = new Set(nodes.filter((node) => node.kind === 'TypeParameter'));
  return nodes.some((node) => {
    const bound = node.kind === 'Identifier' ? checker.bindings.entityOf(module, node) : undefined;
    return (
      bound?.kind === 'self' ||
      (bound?.kind === 'type' &&
        bound.declaration.kind === 'TypeParameter' &&
        !declaredHere.has(bound.declaration))
    );
  });
}

/**
 * Whether `item` declares the field `node`: a struct's own, one of its variants', or a trait's;
 * a shape's fields are no item's.
 */
function declaresField(
  item: Declaration | Invalid,
  node: NodeOf<string>,
): item is Extract<FieldOwner, Declaration> {
  switch (item.kind) {
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
      return item.fields.some((field) => field === node);
    case 'EnumDeclaration':
      return item.variants.some(
        (variant) => variant.kind === 'Variant' && variant.fields.some((field) => field === node),
      );
    case 'TraitDeclaration':
      return item.members.some((member) => member === node);
    default:
      return false;
  }
}
