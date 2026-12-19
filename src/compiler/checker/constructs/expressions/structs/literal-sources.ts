/**
 * Where each field of a struct literal gets its value (§5.2), recorded per literal for lowering and
 * compile time (literal-fields/index.ts checks the items): an item's value, the leading spread, or
 * the field's default, each naming its field. The sources follow declaration order, which
 * evaluation follows; a field is read from the spread by its name, wherever the spread's type lays
 * it out (§5.2 "Field order").
 */

import type { Expression } from '../../../../syntax/expressions/index.ts';
import type {
  FieldsLiteral,
  StructComprehension,
} from '../../../../syntax/expressions/structs/index.ts';
import type { LiteralSources } from '../../../contexts/body/body-context.ts';
import type { Pass, Passes, PassTable } from '../../../contexts/passes/passes.ts';
import type { FieldSource } from '../../../surface/body/checked-body.ts';
import type { MadeCall } from '../../../surface/calls/call-walks.ts';
import type { FunctionCall } from '../../../surface/calls/resolved-call.ts';
import type { FieldMember } from '../../../types/type/index.ts';

/**
 * The struct literals of one body, each with the fields it builds and where their values come
 * from.
 */
export class StructLiterals implements LiteralSources {
  readonly #sources: PassTable<FieldsLiteral, readonly FieldSource[]>;
  readonly #fields: PassTable<FieldsLiteral, readonly FieldMember[]>;

  constructor(passes: Passes) {
    this.#sources = passes.table();
    this.#fields = passes.table((fields, by) => fields.map(by.field));
  }

  record(literal: FieldsLiteral, sources: readonly FieldSource[]): void {
    this.#sources.set(literal, sources);
  }

  recordFields(literal: FieldsLiteral, fields: readonly FieldMember[]): void {
    this.#fields.set(literal, fields);
  }

  sourcesOf(literal: FieldsLiteral, pass?: Pass): readonly FieldSource[] | undefined {
    return this.#sources.get(literal, pass);
  }

  fieldsOf(literal: FieldsLiteral, pass?: Pass): readonly FieldMember[] | undefined {
    return this.#fields.get(literal, pass);
  }

  /** The calls of the fields functions the literals leave fields to the defaults of, at each. */
  made(): readonly MadeCall[] {
    return this.#sources.entries().flatMap(([site, sources]) => {
      const defaulted = sources.find((source) => source.kind === 'default');
      return defaulted === undefined ? [] : [{ kind: 'call', site, call: defaulted.call } as const];
    });
  }
}

/** What a literal gives its fields, by their positions in declaration order. */
export interface LiteralGiven {
  readonly fields: readonly FieldMember[];
  /** The value an item gives each field it names. */
  readonly given: ReadonlyMap<number, Expression>;
  /** The leading spread, with the names of the fields of the type it spreads, in its order. */
  readonly spread: { readonly from: Expression; readonly names: readonly string[] } | undefined;
  /** The call computing each field's default, if it has one. */
  readonly defaulted: readonly (FunctionCall | undefined)[];
  /** The leading spread giving the fields none of `fields` names, known per instantiation. */
  readonly rest?: Expression | undefined;
  /** The struct comprehension the literal ends with, and the positions of the fields it gives. */
  readonly comprehended?:
    | { readonly node: StructComprehension; readonly indices: ReadonlySet<number> }
    | undefined;
}

/**
 * Each field's source in declaration order, the spread giving the rest, or else its default's
 * call; then the spread giving every field none names, where they are known only per
 * instantiation; then the comprehension, the source of every field it gives. Undefined if one has
 * none.
 */
export function sourcesOf({
  fields,
  given,
  spread,
  defaulted,
  rest,
  comprehended,
}: LiteralGiven): readonly FieldSource[] | undefined {
  const sources: FieldSource[] = [];
  const own = [...fields.entries()].filter(([index]) => comprehended?.indices.has(index) !== true);
  for (const [index, { name: field }] of own) {
    const value = given.get(index);

    const call = defaulted[index];
    if (value !== undefined) {
      sources.push({ field, kind: 'value', value });
    } else if (spread?.names.includes(field) === true) {
      sources.push({ field, kind: 'spread', from: spread.from });
    } else if (spread === undefined && call !== undefined) {
      sources.push({ field, kind: 'default', call });
    } else if (rest === undefined) {
      return undefined;
    }
  }
  if (rest !== undefined) {
    sources.push({ kind: 'rest', from: rest });
  }
  return comprehended === undefined
    ? sources
    : [...sources, { kind: 'comprehension', comprehension: comprehended.node }];
}
