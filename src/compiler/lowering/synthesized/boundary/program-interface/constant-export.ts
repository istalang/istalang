/**
 * A constant's value as JSON for a program's interface (`ista build --interface --const`, proposal
 * 26 §7): §17.4's JSON, every function in it written as its start key. A function has no codec, so
 * a constant holding one (the wiring of an app) can't be written whole by its type's codecs; and
 * its codecs alone must decide every other part's JSON, so a key, a tag or a `Duration`'s text is
 * never spelled twice.
 *
 * - **Walked at compile time, written by the codecs at build time.** The walk follows the value the
 *   checker computed (`ConstantForm`) beside its type. A part whose type has codecs is a *leaf*,
 *   written by its codecs when the build runs them (a start returning every leaf); only the parts on
 *   the way to a function are walked here: a struct or variant by its derived form's keys and tag,
 *   a tuple or array as an array, a map by its keys' text, an optional's `none` as `null`.
 * - **A function's key** is its start's (§17.3): a named top-level function's, or the lambda a
 *   top-level constant holds; the build lists those starts. A lambda anywhere else, or a function
 *   no host may start, has none, which the export refuses at its location.
 * - Keys are sorted on assembly as every codec sorts them (§17.4).
 */

import type {
  DataPath,
  DataStep,
} from '../../../../../foundation/language/values/constant-data.ts';
import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type {
  ConstantCode,
  ConstantForm,
} from '../../../../checker/surface/declared/constant-form.ts';
import type { JsonField } from '../../../../checker/surface/declared/json-form.ts';
import { variantTagKey } from '../../../../checker/surface/declared/json-form.ts';
import { namedValues } from '../../../../checker/types/type/fields/field-order.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import { arrayElement, wellKnownArguments } from '../../../../checker/types/type/well-known.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { ConstantDeclaration } from '../../../../syntax/declarations/index.ts';
import type { Lowering } from '../../../context.ts';
import type { HostExternDeclaration } from '../../../tables/entries.ts';
import { startableOf } from '../starts.ts';
import { pointerToken } from './json-schemas.ts';

/** A declaration whose exported values the leaves' program stands at, for its traces. */
export type LeavesAnchor = ConstantDeclaration | HostExternDeclaration;

/** A part written by its type's codecs at build time. */
export interface ConstantLeaf {
  readonly form: ConstantForm;
  readonly type: Type;
}

/** A constant's JSON, its leaves left as holes the build fills by their place in `leaves`. */
export type ExportedJson =
  | { readonly kind: 'leaf'; readonly leaf: number }
  | { readonly kind: 'key'; readonly key: string }
  /** A variant's tag. */
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'object'; readonly entries: readonly (readonly [string, ExportedJson])[] }
  | { readonly kind: 'array'; readonly items: readonly ExportedJson[] }
  | { readonly kind: 'null' };

/** Where a part of a constant is written: its path from the root, by data steps. */
interface ExportedPart {
  /** The JSON pointer of the part in the constant's JSON (RFC 6901). */
  readonly pointer: string;
  readonly path: DataPath;
}

/** A part of a constant the export can't write, and why. */
export interface ExportProblem {
  readonly path: DataPath;
  readonly message: string;
}

/** A constant walked for its JSON. */
interface ExportedConstant {
  readonly json: ExportedJson;
  /** Every part written, the root's first. */
  readonly parts: readonly ExportedPart[];
  readonly problems: readonly ExportProblem[];
  /** The functions it names, each a start its keys need listed. */
  readonly functions: readonly (FunctionDeclaration | ConstantDeclaration)[];
}

/**
 * The walk of constants for the export, sharing one list of leaves, so the build writes every
 * constant's in one run.
 */
export interface ConstantExport {
  /** The leaves walked so far, in the order their holes number them. */
  readonly leaves: readonly ConstantLeaf[];
  /** The declaration the leaves' program stands at: the first one walked. */
  readonly anchor: LeavesAnchor | undefined;
  /** `declaration`'s value, of type `type`, computed as `form`, walked for its JSON. */
  readonly constant: (
    declaration: ConstantDeclaration,
    form: ConstantForm,
    type: Type,
  ) => ExportedConstant;
  /** An annotation's value on `on`, of its struct type `type`, walked for its JSON. */
  readonly annotation: (on: LeavesAnchor, form: ConstantForm, type: Type) => ExportedConstant;
}

/** The export's walk of `lowering`'s constants (`ConstantExport`). */
export function constantExportOf(lowering: Lowering): ConstantExport {
  const leaves: ConstantLeaf[] = [];
  let anchor: LeavesAnchor | undefined;
  const walked = (on: LeavesAnchor, walk: Walk, form: ConstantForm, type: Type) => {
    anchor ??= on;
    const json = walk.part(form, type, { pointer: '', path: [] });
    return { json, parts: walk.parts, problems: walk.problems, functions: walk.functions };
  };
  return {
    leaves,
    get anchor() {
      return anchor;
    },
    constant: (declaration, form, type) =>
      walked(declaration, new Walk(lowering, leaves, declaration), form, type),
    annotation: (on, form, type) => walked(on, new Walk(lowering, leaves, undefined), form, type),
  };
}

/** One constant's walk (the banner). */
class Walk {
  readonly parts: ExportedPart[] = [];
  readonly problems: ExportProblem[] = [];
  readonly functions: (FunctionDeclaration | ConstantDeclaration)[] = [];
  readonly #lowering: Lowering;
  readonly #leaves: ConstantLeaf[];
  /** The constant walked, whose own lambda is its start; none for an annotation's value. */
  readonly #declaration: ConstantDeclaration | undefined;

  constructor(
    lowering: Lowering,
    leaves: ConstantLeaf[],
    declaration: ConstantDeclaration | undefined,
  ) {
    this.#lowering = lowering;
    this.#leaves = leaves;
    this.#declaration = declaration;
  }

  part(form: ConstantForm, type: Type, at: ExportedPart): ExportedJson {
    this.parts.push(at);
    if (form.kind === 'function') {
      return this.#function(form.code, at);
    }
    if (!holdsFunction(form) && this.#lowering.checker.json.codecOf(type, 'write') !== undefined) {
      this.#leaves.push({ form, type });
      return { kind: 'leaf', leaf: this.#leaves.length - 1 };
    }
    return this.#container(form, type, at);
  }

  /** A part holding a function, which no codec writes: by its type's JSON shape (the banner). */
  #container(form: ConstantForm, type: Type, at: ExportedPart): ExportedJson {
    const { checker } = this.#lowering;
    switch (form.kind) {
      case 'member':
        return form.value.kind === 'primitive' && form.value.value === null
          ? { kind: 'null' }
          : this.part(form.value, form.member, at);
      case 'struct': {
        const named = namedValues(this.#lowering.tables.declared.fieldsOf(type) ?? [], form.fields);
        return this.#object(this.#fieldsOf(type), (field) => named.get(field.name), at);
      }
      case 'variant': {
        const fields = this.#variantOf(type, form.name);
        // A variant's fields stand in declaration order in both its form and its value.
        const valueAt = (field: JsonField) => form.fields[fields.indexOf(field)];
        return this.#object(fields, valueAt, at, form.name);
      }
      case 'tuple':
        return this.#array(form.elements, (index) => tupleElement(type, index), at);
      case 'array': {
        const element = arrayElement(checker, type);
        return this.#array(form.elements, () => element, at);
      }
      case 'map':
        return this.#map(form.entries, type, at);
      default:
        return this.#refuse(at, `this part can't be written as JSON`);
    }
  }

  /** The JSON fields of struct type `type`, by their order in a struct form. */
  #fieldsOf(type: Type): readonly JsonField[] {
    const form = this.#lowering.checker.json.derivedFormOf(type);
    return form?.kind === 'record' ? form.fields : [];
  }

  /** The JSON fields of `type`'s variant `name`, by their order in a variant form. */
  #variantOf(type: Type, name: string): readonly JsonField[] {
    const form = this.#lowering.checker.json.derivedFormOf(type);
    return form?.kind === 'enum'
      ? (form.variants.find((each) => each.name === name)?.fields ?? [])
      : [];
  }

  /** An object of `fields`, each `valueAt` it, tagged by the variant `tag` names, if any. */
  #object(
    fields: readonly JsonField[],
    valueAt: (field: JsonField) => ConstantForm | undefined,
    at: ExportedPart,
    tag?: string,
  ): ExportedJson {
    const entries: [string, ExportedJson][] =
      tag === undefined ? [] : [[variantTagKey, { kind: 'text', text: tag }]];
    fields.forEach((field, position) => {
      const value = valueAt(field);
      if (field.kind === 'skipped' || value === undefined) {
        return;
      }
      const step: DataStep =
        tag === undefined
          ? { kind: 'field', name: field.name }
          : { kind: 'variantField', name: field.name, position };
      entries.push([field.key, this.part(value, field.type, child(at, field.key, step))]);
    });
    return { kind: 'object', entries };
  }

  #array(
    elements: readonly ConstantForm[],
    typeAt: (index: number) => Type | undefined,
    at: ExportedPart,
  ): ExportedJson {
    const items = elements.map((element, index) => {
      const type = typeAt(index) ?? unreachable('An element of a checked constant has a type.');
      return this.part(element, type, child(at, String(index), { kind: 'item', index }));
    });
    return { kind: 'array', items };
  }

  #map(
    entries: readonly (readonly [ConstantForm, ConstantForm])[],
    type: Type,
    at: ExportedPart,
  ): ExportedJson {
    const [, valueType] = wellKnownArguments(this.#lowering.checker, wellKnown.map, type) ?? [];
    const written: [string, ExportedJson][] = [];
    for (const [key, value] of entries) {
      const text = keyText(key);
      if (text === undefined || valueType === undefined) {
        return this.#refuse(at, 'a map holding a function is written only with String or Int keys');
      }
      const step: DataStep = { kind: 'entry', key: text };
      written.push([text, this.part(value, valueType, child(at, text, step))]);
    }
    return { kind: 'object', entries: written };
  }

  /** A function's start key (the banner); refused when it has none. */
  #function(code: ConstantCode, at: ExportedPart): ExportedJson {
    const target = this.#startedBy(code, at);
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

  /** What a host starts to run `code`: the function it names, or this constant's own lambda. */
  #startedBy(
    code: ConstantCode,
    at: ExportedPart,
  ): FunctionDeclaration | ConstantDeclaration | undefined {
    switch (code.kind) {
      case 'named':
        return code.call.function;
      case 'lambda':
        return at.path.length === 0 ? this.#declaration : undefined;
      case 'converted':
        return code.value.kind === 'function' ? this.#startedBy(code.value.code, at) : undefined;
      default: {
        const unhandled: never = code;
        return unhandled;
      }
    }
  }

  #refuse(at: ExportedPart, message: string): ExportedJson {
    this.problems.push({ path: at.path, message });
    return { kind: 'null' };
  }
}

/** Whether `form` holds a function at any depth. */
function holdsFunction(form: ConstantForm): boolean {
  switch (form.kind) {
    case 'function':
      return true;
    case 'struct':
    case 'variant':
      return form.fields.some(holdsFunction);
    case 'tuple':
    case 'array':
      return form.elements.some(holdsFunction);
    case 'map':
      return form.entries.some(([key, value]) => holdsFunction(key) || holdsFunction(value));
    case 'member':
      return holdsFunction(form.value);
    case 'primitive':
    case 'decimal':
      return false;
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** The part of `at` reached by `step`, its pointer extended by `token`. */
function child(at: ExportedPart, token: string, step: DataStep): ExportedPart {
  return {
    pointer: `${at.pointer}/${pointerToken(token)}`,
    path: [...at.path, step],
  };
}

function tupleElement(type: Type, index: number): Type | undefined {
  return type.kind === 'tuple' ? type.elements[index] : undefined;
}

/** A map key's text as its codec writes it (§17.4: its `toString`), for a `String` or an `Int`. */
function keyText(key: ConstantForm): string | undefined {
  if (key.kind !== 'primitive') {
    return undefined;
  }
  const { value } = key;
  return typeof value === 'string' || typeof value === 'bigint' ? String(value) : undefined;
}
