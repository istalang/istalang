/**
 * Writing `json._fromJson<T>` (codecs.ts): its parameters are the `Json` and its path, and it
 * returns a `Result<T>`. It reads the way the encoder writes, stopping at the first part that
 * doesn't fit: each part's codec and each helper returns a `Result`, and an `Err` is passed on as
 * this codec's own, with the path it names. A literal type, or a union of literals, reads its base
 * and accepts only a value equal to one of its literals; a difference reads its left side and
 * refuses a value its right side holds. Omitted fields run their declared defaults through the fields entry after supplied
 * members have decoded. JSON field presence is independent of the JSON value stored there.
 */

import type { Argument } from '../../../../definition/instructions/calls.ts';
import type { Register } from '../../../../definition/operands.ts';
import {
  type CodecHelper,
  codecHelpers,
} from '../../../../foundation/language/well-known/codecs.ts';
import { resultVariants } from '../../../../foundation/language/well-known/variants.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  type DerivedForm,
  type JsonField,
  variantTagKey,
} from '../../../checker/surface/declared/json-form.ts';
import { typeText } from '../../../checker/types/text/type-text.ts';
import { namedValues } from '../../../checker/types/type/fields/field-order.ts';
import {
  type LiteralType,
  membersOf,
  type NominalType,
  type StructValueType,
  type Type,
} from '../../../checker/types/type/index.ts';
import { intType, stringType } from '../../../checker/types/type/primitives.ts';
import { type ClosedCall, closeCall, closeFunctionCall } from '../../calls/closed-calls.ts';
import { literalValue, oneValueIn } from '../../values/members/index.ts';
import { branchOnMembers } from '../../values/members/tests.ts';
import { noneOf } from '../../values/optionals.ts';
import type { SynthesizedCode } from '../index.ts';
import { codecCall } from './codec-calls.ts';

/** The body of `_fromJson<T>`, written into `code`. */
export class Decoder {
  readonly #code: SynthesizedCode;
  readonly #result: NominalType;

  constructor(code: SynthesizedCode, result: NominalType) {
    this.#code = code;
    this.#result = result;
  }

  read(form: DerivedForm): void {
    const code = this.#code;
    const [json, path] = code.parameters;
    if (json === undefined || path === undefined) {
      unreachable('A decoder takes the Json it reads and its path.');
    }
    switch (form.kind) {
      case 'host': {
        const decode = this.#helper(codecHelpers.decodeHandle, [form.type]);
        code.return(this.#ok(code.call(decode, [json, path])));
        return;
      }
      case 'record': {
        const fields = this.#passed(code.call(this.#helper(codecHelpers.fields), [json, path]));
        code.return(this.#ok(this.#construct(form.type, form.fields, { object: fields, path })));
        return;
      }
      case 'tuple': {
        const { elements } = form.type;
        const count = code.constant(BigInt(elements.length), intType);
        const items = this.#passed(
          code.call(this.#helper(codecHelpers.elements), [json, path, count]),
        );
        const values = elements.map((element, index) => {
          const position = code.constant(BigInt(index), intType);
          const item = code.call(this.#helper(codecHelpers.element), [items, position]);
          const at = code.call(this.#helper(codecHelpers.elementPath), [path, position]);
          return this.#passed(code.call(this.#codec(element), [item, at]));
        });
        code.return(this.#ok(code.tuple(values)));
        return;
      }
      case 'enum':
        this.#enum(form, json, path);
        return;
      case 'literals':
        this.#literals(form, json, path);
        return;
      case 'difference':
        this.#difference(form, json, path);
        return;
      default: {
        const unhandled: never = form;
        unreachable(`No decoder for ${JSON.stringify(unhandled)}.`);
      }
    }
  }

  /** The codec reading `type`. */
  #codec(type: Type): ClosedCall {
    return codecCall(this.#code.checker, undefined, type, 'read');
  }

  /** The variant its tag names, each variant tried in order, else an `Err`. */
  #enum(form: Extract<DerivedForm, { kind: 'enum' }>, json: Register, path: Register): void {
    const code = this.#code;
    const { type } = form;
    const fields = this.#passed(code.call(this.#helper(codecHelpers.fields), [json, path]));
    const key = code.constant(variantTagKey, stringType);
    const tag = this.#passed(code.call(this.#helper(codecHelpers.tag), [fields, key, path]));
    for (const variant of form.variants) {
      const matched = code.code.newLabel();
      const next = code.code.newLabel();
      const name = code.constant(variant.name, stringType);
      code.code.branch(code.equal(tag, name), matched, next, code.span);
      code.code.place(matched);
      code.return(
        this.#ok(this.#construct(type, variant.fields, { object: fields, path }, variant.name)),
      );
      code.code.place(next);
    }
    code.return(code.call(this.#helper(codecHelpers.unknownVariant, [type]), [tag, key, path]));
  }

  /**
   * The literal the value read is: each base's codec reads it in turn, a base that can't moving on
   * to the next, and the value read is compared with that base's literals, else an `Err` naming
   * them all. A union of literals' member holds nothing; a lone literal type is its base's value
   * (§4.3).
   */
  #literals(
    form: Extract<DerivedForm, { kind: 'literals' }>,
    json: Register,
    path: Register,
  ): void {
    const code = this.#code;
    const { type, groups } = form;
    const none = code.code.newLabel();
    for (const group of groups) {
      const next = code.code.newLabel();
      const read = code.call(this.#codec(group.base), [json, path]);
      const value = code.ok(read, this.#result, () => code.code.jump(next, code.span));
      for (const literal of group.literals) {
        const matched = code.code.newLabel();
        const other = code.code.newLabel();
        const equal = code.equal(value, code.constant(literalValue(literal), literal));
        code.code.branch(equal, matched, other, code.span);
        code.code.place(matched);
        code.return(
          this.#ok(type.kind === 'union' ? oneValueIn(code, type, literal, code.span) : value),
        );
        code.code.place(other);
      }
      code.code.jump(none, code.span);
      code.code.place(next);
    }
    code.code.place(none);
    const spelled = code.constant(
      literalsText(groups.flatMap(({ literals }) => literals)),
      stringType,
    );
    code.return(code.call(this.#helper(codecHelpers.notAmong, [type]), [json, path, spelled]));
  }

  /**
   * The value its left side's codec reads, unless its right side holds it, which is an `Err`
   * naming the difference (proposal 21, Rule 6).
   */
  #difference(
    form: Extract<DerivedForm, { kind: 'difference' }>,
    json: Register,
    path: Register,
  ): void {
    const code = this.#code;
    const { of, minus } = form.type;
    // Lowering lays a difference out as its left side's concrete type, which the value read is.
    const laidOut = code.tables.declared.concrete(form.type);
    const value = this.#passed(code.call(this.#codec(of), [json, path]));
    const refused = code.code.newLabel();
    const kept = code.code.newLabel();
    branchOnMembers(
      code,
      { value: { register: value, type: laidOut }, members: membersOf(minus) },
      { matched: refused, otherwise: kept },
      code.span,
    );
    code.code.place(kept);
    code.return(this.#ok(value));
    code.code.place(refused);
    const spelled = code.constant(typeText(form.type), stringType);
    code.return(code.call(this.#helper(codecHelpers.notAmong, [laidOut]), [json, path, spelled]));
  }

  /** Decode every supplied field before a missing or skipped initializer can execute. */
  #construct(
    type: StructValueType,
    fields: readonly JsonField[],
    input: { object: Register; path: Register },
    variant?: string,
  ): Register {
    const code = this.#code;
    const args = new Map<string, Register | Argument>();
    for (const field of fields) {
      if (field.kind === 'key') {
        args.set(field.name, this.#field(field, input));
      }
    }
    for (const field of fields) {
      if (field.kind === 'skipped') {
        args.set(
          field.name,
          field.missing.kind === 'initializer'
            ? { kind: 'omitted' }
            : code.call(closeCall(field.missing.call, undefined, code.checker), []),
        );
      }
    }
    if (type.kind === 'nominal' && fields.some((f) => f.missing.kind === 'initializer')) {
      const call = code.checker.json.fieldsCall(type, variant);
      const instance = closeFunctionCall(call, undefined, code.checker);
      const target = code.tables.leavingOutIndex(instance);
      const argumentsInOrder = instance.declaration.parameters.map((parameter) => {
        const name = parameter.kind === 'Parameter' ? parameter.name?.text : undefined;
        return (
          (name === undefined ? undefined : args.get(name)) ??
          unreachable('Each decoded field supplies a parameter.')
        );
      });
      return code.call(target, argumentsInOrder, code.tables.declared.concrete(type));
    }
    const values = fields.map(({ name }) => {
      const arg = args.get(name);
      return typeof arg === 'number'
        ? arg
        : unreachable('A row without initializers has every field.');
    });
    return variant !== undefined && type.kind === 'nominal'
      ? code.variant(type, variant, values)
      : code.struct(type, namedValues(fields, values));
  }

  /** Only a present key runs its codec when omission selects a declared initializer. */
  #field(
    field: Extract<JsonField, { kind: 'key' }>,
    { object, path }: { readonly object: Register; readonly path: Register },
  ): Register | Argument {
    const code = this.#code;
    const key = code.constant(field.key, stringType);
    const read = () => {
      const at = code.call(this.#helper(codecHelpers.fieldPath), [path, key]);
      const json =
        field.missing.kind === 'required'
          ? this.#passed(code.call(this.#helper(codecHelpers.field), [object, key, path]))
          : code.call(this.#helper(codecHelpers.optionalField), [object, key]);
      const decode =
        field.codec === undefined
          ? this.#codec(field.type)
          : closeCall(field.codec.read, undefined, code.checker);
      return this.#passed(code.call(decode, [json, at]));
    };
    if (field.missing.kind === 'required') {
      return read();
    }
    const condition = code.call(this.#helper(codecHelpers.hasField), [object, key]);
    const present = code.code.newLabel();
    const done = code.code.newLabel();
    code.code.branch(condition, present, done, code.span);
    code.code.place(present);
    const register = read();
    if (field.missing.kind === 'initializer') {
      code.code.place(done);
      return { kind: 'whenGiven', condition, register };
    }
    // A supplied null goes to the replaceable codec; a missing nullable field always holds none.
    const layout = code.tables.declared.concrete(field.type);
    const join = code.code.newLabel();
    const dst = code.code.allocate(code.typed(layout));
    code.code.emit({ kind: 'copy', span: code.span, dst, src: register });
    code.code.jump(join, code.span);
    code.code.place(done);
    const absent = noneOf(code, layout, code.span);
    code.code.emit({ kind: 'move', span: code.span, dst, src: code.code.take(absent, code.span) });
    code.code.place(join);
    return dst;
  }

  /** The value an `Ok` in `result` holds; an `Err` is returned as this codec's own. */
  #passed(result: Register): Register {
    const code = this.#code;
    return code.ok(result, this.#result, (error) => {
      code.return(code.variant(this.#result, resultVariants.err, [error]));
    });
  }

  #ok(value: Register): Register {
    return this.#code.variant(this.#result, resultVariants.ok, [value]);
  }

  #helper(name: CodecHelper, typeArguments: readonly Type[] = []): ClosedCall {
    const { checker } = this.#code;
    return closeCall(checker.json.callOf(name, typeArguments), undefined, checker);
  }
}

/** `literals` as a failure names what it expected: `"draft", "sent" or "failed"`. */
function literalsText(literals: readonly LiteralType[]): string {
  const spelled = literals.map((literal) => typeText(literal));
  const last = spelled.pop();
  return spelled.length === 0 ? (last ?? '') : `${spelled.join(', ')} or ${last}`;
}
