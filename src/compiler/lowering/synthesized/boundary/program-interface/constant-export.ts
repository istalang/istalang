/**
 * A constant's value as JSON for a program's interface (`ista build --interface --const`, proposal
 * 26 §7): §17.4's JSON, every function in it written as its start key. A function has no codec, so
 * a constant holding one (the wiring of an app) can't be written whole by its type's codecs.
 *
 * - **Walked at compile time, its leaves written by their codecs at build time** (decisions.md,
 *   "the constant export walk"). The walk follows the value the checker computed (`ConstantForm`)
 *   beside its type, through every part whose codec is derived: a struct or variant by its derived
 *   form's fields (their keys, `@JsonSkip`, the `_type` tag), a tuple or array as an array, a map with
 *   `String` or `Int` keys by its keys' text, an optional's `none` as `null`, a union's member as
 *   itself where the union has a codec (an optional, literals) and refused where it has none, since
 *   nothing in the member's JSON would say which it is; a value an `any` type holds as itself, by
 *   the type it holds, which the export records beside the JSON (`held`), never as a tag in it.
 *   Every other part is a *leaf*, written when the build runs its codec (constant-leaves.ts): a
 *   declared codec (a primitive's, a `Duration`'s, one a module declares), or a field's own
 *   (`@JsonBigInt`). A test holds the walk to the encoder: a function-free constant's JSON is
 *   exactly what its codec writes.
 * - **Types stay as written**, as every key the interface persists spells them and as a codec is
 *   chosen by them; only the leaves' program lays one out, for the register a leaf is read into.
 * - **A function's key** is its start's (§17.3), its target the one a whole build lists for it
 *   (../starts/held-functions.ts): the instance a named top-level or static function is referenced
 *   at, its type arguments included, or the lambda the exported constant holds there. A lambda in
 *   an annotation's value, or a function no host may start, has none, which the export refuses at
 *   its location, where a whole build only leaves it out.
 * - Each walk returns its JSON, its leaves inside it, and what it met; nothing is kept between walks.
 *   Keys are sorted where the JSON is assembled, as every codec sorts them.
 */

import type {
  HoldingPath,
  HoldingStep,
} from '../../../../../foundation/language/values/constant-data.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { FunctionCall } from '../../../../checker/surface/calls/resolved-call.ts';
import { declaredPositionOf } from '../../../../checker/surface/declared/checked-layout.ts';
import type {
  ConstantForm,
  FunctionForm,
} from '../../../../checker/surface/declared/constants/constant-form.ts';
import type { DerivedForm, JsonField } from '../../../../checker/surface/declared/json-form.ts';
import { variantTagKey } from '../../../../checker/surface/declared/json-form.ts';
import { noJsonFormText } from '../../../../checker/surface/declared/json-formless.ts';
import { variantNamedIn } from '../../../../checker/surface/fields/named-variants.ts';
import { namedValues } from '../../../../checker/types/type/fields/field-order.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import type { ConstantDeclaration } from '../../../../syntax/declarations/index.ts';
import type { Lowering } from '../../../context.ts';
import type { StartTarget } from '../../../tables/entries.ts';
import { type Place, placesOf } from '../constant-places.ts';
import { startTargetAt } from '../starts/held-functions.ts';
import { startableOf } from '../starts/starts.ts';
import { pointerToken } from './json-schemas.ts';

/** A part written by a codec at build time: its type's, or its field's own. */
export interface ConstantLeaf {
  readonly form: ConstantForm;
  readonly type: Type;
  /** A field's own codec writing it (`@JsonBigInt`), in place of its type's. */
  readonly codec?: FunctionCall | undefined;
}

/** A value's JSON, its leaves left as holes the build fills, in the order `leavesIn` gives. */
export type ExportedJson =
  | { readonly kind: 'leaf'; readonly leaf: ConstantLeaf }
  | { readonly kind: 'key'; readonly key: string }
  /** A variant's tag. */
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'object'; readonly entries: readonly (readonly [string, ExportedJson])[] }
  | { readonly kind: 'array'; readonly items: readonly ExportedJson[] }
  | { readonly kind: 'null' };

/** Where a part of a value is written: its JSON pointer (RFC 6901), and its data path. */
interface ExportedPart {
  readonly pointer: string;
  readonly path: HoldingPath;
}

/** A part of a value the export can't write, and why. */
export interface ExportProblem {
  readonly path: HoldingPath;
  readonly message: string;
}

/** A value walked for its JSON. */
export interface ExportedValue {
  readonly json: ExportedJson;
  /** Every part written, the root's first. */
  readonly parts: readonly ExportedPart[];
  /** The type of each part an `any` type holds, by its pointer: its static type doesn't say. */
  readonly held: Readonly<Record<string, Type>>;
  readonly problems: readonly ExportProblem[];
  /** The functions it names, each a start its keys need listed. */
  readonly functions: readonly StartTarget[];
}

/**
 * `form`, of type `type`, walked for its JSON (the banner); `own` the constant it is the whole value
 * of, whose lambda is its start, none for an annotation's value.
 */
export function exportedValue(
  lowering: Lowering,
  value: {
    readonly form: ConstantForm;
    readonly type: Type;
    readonly own: ConstantDeclaration | undefined;
  },
): ExportedValue {
  const walk = new Walk(lowering, value.own);
  const json = walk.part(value.form, value.type, { pointer: '', path: [] });
  const { parts, held, problems, functions } = walk;
  return { json, parts, held, problems, functions };
}

/** The leaves of `json`, in the order the build fills its holes. */
export function leavesIn(json: ExportedJson): readonly ConstantLeaf[] {
  switch (json.kind) {
    case 'leaf':
      return [json.leaf];
    case 'object':
      return json.entries.flatMap(([, value]) => leavesIn(value));
    case 'array':
      return json.items.flatMap(leavesIn);
    case 'key':
    case 'text':
    case 'null':
      return [];
    default: {
      const unhandled: never = json;
      return unhandled;
    }
  }
}

/** One value's walk (the banner). */
class Walk {
  readonly parts: ExportedPart[] = [];
  readonly held: Record<string, Type> = {};
  readonly problems: ExportProblem[] = [];
  readonly functions: StartTarget[] = [];
  readonly #lowering: Lowering;
  /** The constant whose value is walked, whose lambdas start; none for an annotation's value. */
  readonly #own: ConstantDeclaration | undefined;

  constructor(lowering: Lowering, own: ConstantDeclaration | undefined) {
    this.#lowering = lowering;
    this.#own = own;
  }

  part(form: ConstantForm, type: Type, at: ExportedPart): ExportedJson {
    this.parts.push(at);
    switch (form.kind) {
      case 'function':
        return this.#function(form, type, at);
      case 'member':
        if (!this.#lowering.checker.json.tellsMembersApart(form.holder)) {
          return this.#refuse(at, `this part needs ${noJsonFormText('union')}`);
        }
        // `none` is an optional's only member without a value of its own (§17.4).
        return form.value.kind === 'primitive' && form.value.value === null
          ? { kind: 'null' }
          : this.part(form.value, form.member, at);
      case 'any':
        this.held[at.pointer] = form.member;
        return this.part(form.value, form.member, at);
      case 'struct':
      case 'variant':
        return this.#derived(form, type, at);
      case 'tuple':
        return this.#array(form, type, at);
      case 'array':
        return this.#array(form, type, at);
      case 'map':
        return this.#map(form, type, at);
      case 'primitive':
      case 'decimal':
        return this.#leaf({ form, type }, at);
      default: {
        const unhandled: never = form;
        return unhandled;
      }
    }
  }

  /** A struct or variant: by its derived form's fields, or a leaf where its codec is declared. */
  #derived(
    form: Extract<ConstantForm, { kind: 'struct' | 'variant' }>,
    type: Type,
    at: ExportedPart,
  ): ExportedJson {
    const derived = this.#lowering.checker.json.derivedFormOf(type);
    if (derived === undefined) {
      return this.#leaf({ form, type }, at);
    }
    if (form.kind === 'struct') {
      const named = namedValues(this.#lowering.tables.declared.fieldsOf(type) ?? [], form.fields);
      return this.#object(recordFields(derived), (field) => named.get(field.name), at);
    }
    const fields = variantFields(derived, form.name);
    // A variant's fields stand laid out by name in both its form and its value.
    const valueAt = (field: JsonField) => form.fields[fields.indexOf(field)];
    const { variant } =
      variantNamedIn(this.#lowering.tables.declared, form.type, form.name) ??
      unreachable(`A constant holds no variant '${form.name}'.`);
    const positionOf = (field: JsonField) => declaredPositionOf(variant, field.name);
    return this.#object(fields, valueAt, at, { tag: form.name, positionOf });
  }

  /**
   * An object of `fields`, each `valueAt` it; a variant's tagged by its name, each step naming a
   * field where its constructor takes it.
   */
  #object(
    fields: readonly JsonField[],
    valueAt: (field: JsonField) => ConstantForm | undefined,
    at: ExportedPart,
    variant?: { readonly tag: string; readonly positionOf: (field: JsonField) => number },
  ): ExportedJson {
    const entries: [string, ExportedJson][] =
      variant === undefined ? [] : [[variantTagKey, { kind: 'text', text: variant.tag }]];
    for (const field of fields.filter((each) => each.kind !== 'skipped')) {
      const value =
        valueAt(field) ?? unreachable(`A computed value has its field '${field.name}'.`);
      const step: HoldingStep =
        variant === undefined
          ? { kind: 'field', name: field.name }
          : { kind: 'variantField', name: field.name, position: variant.positionOf(field) };
      const part = child(at, field.key, step);
      entries.push([
        field.key,
        field.codec === undefined
          ? this.part(value, field.type, part)
          : this.#leaf({ form: value, type: field.type, codec: field.codec.write }, part, true),
      ]);
    }
    return { kind: 'object', entries };
  }

  /** A tuple or an array, as an array of its items. */
  #array(
    form: Extract<ConstantForm, { kind: 'tuple' | 'array' }>,
    type: Type,
    at: ExportedPart,
  ): ExportedJson {
    const items = placesOf(this.#lowering, form, type).map((place, index) =>
      this.#place(place, at, String(index)),
    );
    return { kind: 'array', items };
  }

  /** A map by its keys' text (§17.4), when each is a place's (../constant-places.ts); a leaf otherwise. */
  #map(form: Extract<ConstantForm, { kind: 'map' }>, type: Type, at: ExportedPart): ExportedJson {
    const places = placesOf(this.#lowering, form, type);
    const texts = places.map(({ step }) => (step?.kind === 'entry' ? String(step.key) : undefined));
    if (
      places.some(({ type: valueType }) => valueType === undefined) ||
      texts.includes(undefined)
    ) {
      return this.#leaf({ form, type }, at);
    }
    return {
      kind: 'object',
      entries: places.map((place, index) => {
        const text = texts[index] ?? '';
        return [text, this.#place(place, at, text)];
      }),
    };
  }

  /** `place`, a part of `at`, written at `token` in `at`'s JSON. */
  #place({ form, type, step }: Place, at: ExportedPart, token: string): ExportedJson {
    const placed = step ?? unreachable('A part the export writes stands at a place.');
    const known = type ?? unreachable('A part of a computed value has a type.');
    return this.part(form, known, child(at, token, placed));
  }

  /** A part its codec writes; refused where it has none, as a part holding a function hasn't. */
  #leaf(leaf: ConstantLeaf, at: ExportedPart, fieldCodec = false): ExportedJson {
    const writes =
      fieldCodec || this.#lowering.checker.json.codecOf(leaf.type, 'write') !== undefined;
    return writes ? { kind: 'leaf', leaf } : this.#refuse(at, "this part can't be written as JSON");
  }

  /** A function's start key (the banner); refused when it has none. */
  #function(form: FunctionForm, type: Type, at: ExportedPart): ExportedJson {
    const target = startTargetAt(this.#lowering, {
      constant: this.#own,
      form,
      type,
      path: at.path,
    });
    const startable = target === undefined ? undefined : startableOf(this.#lowering, target);
    if (target === undefined || startable === undefined) {
      return this.#refuse(
        at,
        'a function in an exported constant needs a start key: name a top-level function a host may start',
      );
    }
    this.functions.push(target);
    return { kind: 'key', key: startable.key };
  }

  #refuse(at: ExportedPart, message: string): ExportedJson {
    this.problems.push({ path: at.path, message });
    return { kind: 'null' };
  }
}

/** A struct's JSON fields, in the order its value lays them out. */
function recordFields(form: DerivedForm): readonly JsonField[] {
  return form.kind === 'record' ? form.fields : unreachable('A struct value has a record form.');
}

/** The JSON fields of a variant `name`, in declaration order. */
function variantFields(form: DerivedForm, name: string): readonly JsonField[] {
  const variant =
    form.kind === 'enum' ? form.variants.find((each) => each.name === name) : undefined;
  return variant?.fields ?? unreachable(`A variant value's enum has a variant '${name}'.`);
}

/** The part of `at` reached by `step`, its pointer extended by `token`. */
function child(at: ExportedPart, token: string, step: HoldingStep): ExportedPart {
  return { pointer: `${at.pointer}/${pointerToken(token)}`, path: [...at.path, step] };
}
