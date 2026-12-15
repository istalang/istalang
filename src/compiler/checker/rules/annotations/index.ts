/**
 * Annotations (§5.5): struct values computed at compile time, attached to fields, functions, struct
 * declarations, constants and statements. ProgramChecker composes this unit; each item's
 * annotations are checked once, on first demand: by its declaration's check, a body's statement,
 * the boundary's forms or lowering. What they are checked against depends on the item alone: a field's on its type
 * as declared, whatever instance of its struct asks, and an annotation's value is checked on its
 * own.
 *
 * - An annotation is checked as a value of its own in its module, and computed as a top-level
 *   constant is (computation/), so the two can't disagree on what compile time
 *   computes. A value that isn't a struct is no annotation.
 * - What an annotation means decides where it may stand, and none on an anonymous struct's field,
 *   which has no declaration to carry one (§5.5): the json module's on fields (`@JsonSkip` only on
 *   a field with a declared initializer or a default witness for its type,
 *   rules/boundary/json-forms.ts; `@JsonBigInt` only on an `Int`), `@Waypoint` on a statement that
 *   waits, `@Suite` on a function (rules/testing/index.ts says which), `lifetimes`' `@Holds` on an
 *   extern struct and `@Keeps` on an extern function, both of the std's only, since a host keeps no
 *   language values and other code shows what it holds (rules/lifetimes/type-facts/externs.ts reads
 *   them), and any other struct on fields, functions, struct declarations and constants, extern
 *   ones included, kept for tools. The same annotation twice on one item says nothing new, so it
 *   is an error.
 * - A field's and a function's annotations are carried by every instance's entry (lowering), and
 *   their values are computed once, so they name none of their declaration's type parameters; a
 *   struct declaration's, which no entry carries, may (`@Holds<T>`).
 * - Fields of one struct or variant that end up with the same JSON name are reported where they
 *   are declared, since the clash is in the declaration whether or not the type ever crosses.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { WellKnownDeclaration } from '../../../../foundation/language/well-known/index.ts';
import { sameItems } from '../../../../foundation/structures/equality.ts';
import type { EntryTable } from '../../../../foundation/structures/memo/entries/index.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import {
  type GenericDeclaration,
  isGenericDeclaration,
} from '../../../syntax/declarations/binders.ts';
import type { DeclaringField } from '../../../syntax/declarations/fields.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { type Declaration, nameDeclaredBy } from '../../../syntax/declarations/index.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Annotatable, Annotation } from '../../../syntax/items.ts';
import type { Statement } from '../../../syntax/statements/index.ts';
import type { Invalid, NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { AnnotationChecks, CheckerContext, CheckerNote } from '../../contexts/context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import {
  type AnnotationPlace,
  type CheckedAnnotation,
  canAnnotate,
  declarationPlace,
  type Known,
  known,
  statementPlace,
} from '../../surface/declared/checked-annotation.ts';
import { type ConstantForm, sameForm } from '../../surface/declared/constant-form.ts';
import { sameNormalFormSpelled } from '../../types/parts/spellings.ts';
import { typeText } from '../../types/text/type-text.ts';
import { namedValues } from '../../types/type/fields/field-order.ts';
import type { FieldMember } from '../../types/type/index.ts';
import { declaredFieldOf, type FieldOwner } from '../../types/written/keys/declared-fields.ts';
import { computeConstant, computedValues } from '../computation/index.ts';
import { isHint, placeholdersOf } from './hints/table.ts';
import { unknownPlaceholder } from './hints/templates.ts';
import { annotationTypeHead } from './named.ts';
import {
  instanceDependent,
  type Placed,
  type PlaceFacts,
  placements,
  placeText,
} from './placements.ts';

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
  readonly #values: EntryTable<CheckerNote, Annotation, CheckedAnnotation | undefined, ModuleId>;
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
    this.#values = seams.checker.entries.table<Annotation, CheckedAnnotation | undefined, ModuleId>(
      {
        name: 'annotation values',
        compute: (node, module) => this.#value(module, node),
        cyclic: { standIn: () => undefined },
      },
    );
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
    // Make the value the first dependency even when an editor asks for its body first.
    this.#values.get(annotation, module);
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
    // A getter requirement written as a getter is annotated as a function, and checked as one.
    return declared === undefined ||
      declared.node.kind === 'FunctionDeclaration' ||
      (declared.kind === 'structural' && declared.node.kind === 'DeclaredField')
      ? []
      : this.of(declared.module, declared.node, { kind: 'field' });
  }

  /** The name a field has in JSON (§17.4): its `@JsonName`, or its own. */
  jsonNameOf(field: FieldMember): string {
    return this.#textOf(this.ofField(field), 'jsonName', 'name') ?? field.name;
  }

  /** The name `statement`'s `@Waypoint` gives where it waits (§18); undefined without one. */
  waypointOf(module: ModuleId, statement: Statement): string | undefined {
    return this.#textOf(this.of(module, statement, statementPlace(statement)), 'waypoint', 'label');
  }

  suiteTitleOf(_module: ModuleId, declaration: FunctionDeclaration): string | undefined {
    const suite = this.namedOn(declaration, known.suite);
    return suite === undefined ? undefined : this.textsOf(suite).get('title');
  }

  aliasOf(declaration: FunctionDeclaration) {
    const alias = this.namedOn(declaration, known.aliasFor);
    const name = alias === undefined ? undefined : this.textsOf(alias).get('name');
    return alias !== undefined && name !== undefined
      ? {
          name,
          node: alias.node,
          warned: this.namedOn(declaration, known.warn) !== undefined,
        }
      : undefined;
  }

  /** The String fields of `annotation`, by name. */
  textsOf(annotation: CheckedAnnotation): ReadonlyMap<string, string> {
    const { form, type } = annotation;
    if (form.kind !== 'struct') {
      return new Map();
    }
    const named = namedValues(this.#seams.checker.fieldsOf(type) ?? [], form.fields);
    return new Map(
      [...named].flatMap(([name, value]) => {
        const text = textOf(value);
        return text === undefined ? [] : [[name, text] as const];
      }),
    );
  }

  /**
   * Whether `declaration` carries the toolchain's annotation `name` where it means something, read
   * from the annotation's struct head alone (`annotationTypeHead`), never its value: what a body's
   * check asks of an annotation that changes what compiles (`@MustUse`), so checking a body never
   * computes an annotation, and a hint's text is read only once the module is checked (hints/).
   */
  carries(declaration: GenericDeclaration, name: Known): boolean {
    const { checker } = this.#seams;
    const wanted = checker.wellKnownEntity(known[name]);
    const module = checker.moduleOf(declaration);
    return (
      wanted !== undefined &&
      placements[name](declarationPlace(declaration), this.#facts(module)) === undefined &&
      (declaration.annotations ?? []).some(
        (node) => annotationTypeHead(checker, module, node.value) === wanted,
      )
    );
  }

  /** Only evaluate annotations whose known type permits the requested declaration. */
  namedOn(
    declaration: GenericDeclaration,
    knownType: WellKnownDeclaration,
  ): CheckedAnnotation | undefined {
    if (declaration.annotations === undefined) {
      return undefined;
    }
    const { checker } = this.#seams;
    const wanted = checker.wellKnownEntity(knownType);
    if (wanted === undefined) {
      return undefined;
    }
    const module = checker.moduleOf(declaration);
    const place = declarationPlace(declaration);
    for (const node of declaration.annotations) {
      const head = annotationTypeHead(checker, module, node.value);
      if (head === undefined || head === wanted) {
        const annotation = this.#values.get(node, module);
        if (
          annotation?.type.entity === wanted &&
          this.#problem(annotation, { found: [], place, module, item: declaration }) === undefined
        ) {
          return annotation;
        }
      }
    }
    return undefined;
  }

  /** The String field `field` of the annotation `name` among `annotations`, if it is there. */
  #textOf(
    annotations: readonly CheckedAnnotation[],
    name: Known,
    field: string,
  ): string | undefined {
    const found = annotations.find((annotation) => this.knownOf(annotation) === name);
    return found === undefined ? undefined : this.textsOf(found).get(field);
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
          checkerDiagnostics.jsonNameClash(nameDeclaredBy(declared.node).span, name),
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
      const annotation = this.#values.get(node, module);
      const problem =
        annotation === undefined
          ? undefined
          : this.#problem(annotation, { found, place: placed, module, item });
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
   * is declared with there; undefined in an anonymous struct, whose field takes no annotation, as
   * resolving its type reported (§5.5). Its owner is found among the module's items, which checking
   * reads, not by walking its tree, and its type is read here, in the entry of its annotations, so
   * the entry depends on both.
   */
  #fieldPlace(module: ModuleId, node: NodeOf<string>): Placed | undefined {
    const { checker } = this.#seams;
    const owner = checker.inputs.itemsOf(module).find((item) => declaresField(item, node));
    if (owner === undefined) {
      return undefined;
    }
    const field = declaredFieldOf(checker, module, owner, node as DeclaringField);
    return field && { kind: 'field', field };
  }

  /**
   * Why `annotation` doesn't belong on `item`, at `place`, in a std module or not, after those
   * `found` there already.
   */
  #problem(
    annotation: CheckedAnnotation,
    { found, place, module, item }: Standing,
  ): Diagnostic<AnchoredSpan> | undefined {
    const { node, type } = annotation;
    const name = type.entity.declaration.name.text;
    if (found.some((earlier) => earlier.type.entity === type.entity)) {
      return checkerDiagnostics.repeatedAnnotation(node.span, name);
    }
    const toolchains = this.knownOf(annotation);
    const misplaced = placements[toolchains ?? 'any'](place, this.#facts(module));
    if (misplaced === 'elsewhere') {
      return checkerDiagnostics.misplacedAnnotation(node.span, name, placeText(place));
    }
    if (misplaced !== undefined) {
      return misplaced(node.span);
    }
    if (toolchains !== undefined && isHint(toolchains) && isGenericDeclaration(item)) {
      return this.#templateProblem(annotation, placeholdersOf(item));
    }
    const isInstances = place.kind === 'field' || place.kind === 'function';
    return isInstances && instanceDependent(this.#seams.checker, module, annotation)
      ? checkerDiagnostics.annotationOfInstances(node.span, name, placeText(place))
      : undefined;
  }

  /** What a placement reads beyond the place, for an item of `module`. */
  #facts(module: ModuleId): PlaceFacts {
    const { checker } = this.#seams;
    return {
      maySkip: (field) =>
        field.type.kind === 'error' || checker.json.skippedValueOf(field) !== undefined,
      isStd: checker.isStd(module),
    };
  }

  /** The first placeholder of a hint's texts naming none of `names` (§5.5), reported. */
  #templateProblem(
    annotation: CheckedAnnotation,
    names: readonly string[],
  ): Diagnostic<AnchoredSpan> | undefined {
    for (const text of this.textsOf(annotation).values()) {
      const unknown = unknownPlaceholder(text, names);
      if (unknown !== undefined) {
        const name = annotation.type.entity.declaration.name.text;
        return checkerDiagnostics.unknownPlaceholder(annotation.node.span, name, unknown, names);
      }
    }
    return undefined;
  }

  /** `node`'s value as an annotation; undefined after reporting why it isn't one. */
  #value(module: ModuleId, node: Annotation): CheckedAnnotation | undefined {
    const { checker } = this.#seams;
    const checked = this.#bodies.get(node, module);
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
      checker.report(
        module,
        checkerDiagnostics.annotationNotConstant(outcome.part.span, computedValues),
      );
    }
    return outcome.kind === 'computed' ? { node, type, form: outcome.form } : undefined;
  }
}

/**
 * Whether `item` declares the field `node`: a struct's own, one of its variants', or a trait's;
 * an anonymous struct's fields are no item's.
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

/** Where an annotation stands, as its check reads it. */
interface Standing {
  /** The annotations before it on the same item. */
  readonly found: readonly CheckedAnnotation[];
  readonly place: Placed;
  readonly module: ModuleId;
  readonly item: Annotatable & NodeOf<string>;
}

/** The String `form` is; undefined for any other value. */
function textOf(form: ConstantForm): string | undefined {
  return form.kind === 'primitive' && typeof form.value === 'string' ? form.value : undefined;
}
