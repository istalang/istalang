/**
 * Derived codec eligibility follows the parts its codec actually reads or writes (§17.4). A mapped
 * struct type whose keys aren't known yet (§5.2) is judged by every field it may have: its written
 * ones, and its family of fields once for all, through the value type its key parameter indexes,
 * as §5.2 checks such a type once per named entry and once for its other fields.
 */
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { CodecSearch, DerivedForm, JsonField } from '../../surface/declared/json-form.ts';
import { mentionsError } from '../../types/parts/type-parts.ts';
import type { MappedType } from '../../types/type/computed/computed-types.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import { isHandleDeclaration } from '../../types/type/handle-declarations.ts';
import type { TraitBound, Type } from '../../types/type/index.ts';

/** What a derived codec writes and reads of a type: each part's type, named for a diagnostic. */
export interface Part {
  readonly name: string;
  readonly type: Type;
}

/**
 * What `parts` lack: the first that doesn't meet `traitBound` within `search`. A part of the error
 * type, as one the expansion rule cut, is a mistake reported already, so it lacks nothing.
 */
export function partMissing(
  parts: readonly Part[],
  traitBound: TraitBound,
  search: CodecSearch,
): Shortfall | undefined {
  for (const { name, type } of parts.filter((part) => !mentionsError(part.type))) {
    const met = search.trait(type, traitBound);
    if (met === 'endless') {
      return { kind: 'endless', type, bound: traitBound };
    }
    if (met === 'failed') {
      return { kind: 'partUnmet', part: name, bound: traitBound };
    }
  }
  return undefined;
}

/**
 * The parts a derived codec writes and reads through their own types' codecs. A host value's are
 * its type arguments, whose values its host's JSON holds (§17.2); a host handle crosses as its id,
 * holding none.
 */
export function partsOf(form: DerivedForm): readonly Part[] {
  const crossing = (fields: readonly JsonField[]): readonly Part[] =>
    fields
      .filter((field) => field.kind === 'key' && field.codec === undefined)
      .map((field) => ({ name: `field '${field.name}'`, type: field.type }));
  switch (form.kind) {
    case 'record':
      return crossing(form.fields);
    case 'enum':
      return form.variants.flatMap((variant) => crossing(variant.fields));
    case 'tuple':
      return form.type.elements.map((type, index) => ({ name: `element ${index}`, type }));
    case 'literals':
      return form.groups.map(({ base }) => ({ name: 'base', type: base }));
    case 'difference':
      return [{ name: 'left side', type: form.type.of }];
    case 'host': {
      const { declaration } = form.type.entity;
      if (isHandleDeclaration(declaration)) {
        return [];
      }
      const parameters = typeParametersOf(declaration.typeParameters);
      return form.type.arguments.map((type, index) => ({
        name: `type argument '${parameters[index]?.name.text ?? index}'`,
        type,
      }));
    }
    default: {
      const unhandled: never = form;
      return unhandled;
    }
  }
}

/** The fields a mapped struct type whose keys aren't known yet may have, as its codec would cross. */
export function mappedPartsOf(type: MappedType): readonly Part[] {
  return [
    ...type.named.map((field) => ({ name: `field '${field.name}'`, type: field.type })),
    { name: 'each field its keys give', type: type.value },
  ];
}
