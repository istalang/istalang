/**
 * The flow IR (§2–§16): a checked body as the code runs, a control-flow graph of explicit value
 * operations over the body's variables and temporaries, derived from what checking recorded
 * (CheckedBody) and nothing else. Rules over the order code runs in and where values go read it
 * (../../rules/flow/build/ derives it; ../../rules/flow/solve.ts runs a rule forward over it).
 *
 * - **Semantics, not layout.** Calls stay as checked, generic: a call's type arguments may name the
 *   body's own type parameters, and a requirement call stays open, closed per instantiation by
 *   whoever reads it (surface/calls/witness-closing/index.ts). No register, offset or
 *   instance-specific shape.
 * - **Every value has a home and a site.** A name the body declares is a variable, one value for
 *   the whole function; anything else computed is a temporary of the node computing it, so a rule
 *   reports at the node. A name of a top-level constant, extern or context constant is a global.
 * - **A use of a variable is a copy out of it at the name** (`copy` from a variable, its site the
 *   name), and a place passed by `&` or written names its variable as its root; any operation
 *   writing into a variable assigns it whole or declares it, which ends what it held.
 * - **A nested function is a function of its own,** made where the body makes its closure from
 *   the values it captures: a lambda's or local `fn`'s captured variables. A local `fn` is made
 *   where it is declared.
 * - **Code no path reaches is kept,** in blocks nothing jumps to, so every construct the text holds
 *   is in the graph; code checking ruled out (§11.1) was never checked, and is left out.
 * - **Releases** are where the code releases, which lowering writes as said (lowering/flow/): a block
 *   releases its variables at its end and where an exit leaves it. `drop` releases its variable. A
 *   statement releases its temporaries at its end, a header (a condition, a guard, a `match`'s
 *   subject) on each path out of it, an iterable once `iterate` took it, a block the temporaries of
 *   its value but that value. A
 *   `return` releases everything, a function's own block included. Assigning a variable ends what
 *   it held, with no operation of its own.
 * - **A read of a variable at a name** is the variable's value as it stands, a temporary computed
 *   nothing of, which the construct releases apart (`namedReads`): it ends nothing unless it held
 *   its value (held-reads.ts), a holder of its own, which lowering lets go of there or at its last
 *   use.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { FieldLoopHeader } from '../../../syntax/expressions/collections.ts';
import type { Await } from '../../../syntax/expressions/control/index.ts';
import type { Select } from '../../../syntax/expressions/control/select.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Relation } from '../../../syntax/expressions/operators/index.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import type { Identifier, NodeOf } from '../../../syntax/tree/node.ts';
import type { Type } from '../../types/type/index.ts';
import type { WrittenFit } from '../body/checked-fit.ts';
import type { ImplicitRole } from '../calls/call-sites.ts';
import type { ResolvedCall } from '../calls/resolved-call.ts';
import type { ConstantForm } from '../declared/constant-form.ts';
import type { RequiredField } from '../fields/checked-field.ts';
import type { PartStep } from '../patterns/checked-steps.ts';
import type { TypeTest } from '../patterns/checked-tests.ts';

/** A value of a flow function, by its position in `FlowFunction.values`. */
export type ValueId = number;

/**
 * How a call fills its callee's context (§6.1), as its binding's context source says: of the
 * struct an argument spreads, by name; or of what the functions around it provide, each field
 * read where the call is, none where its callee takes no context.
 */
export type ContextFill =
  | { readonly kind: 'provided'; readonly fields: readonly ProvidedField[] }
  | { readonly kind: 'spread'; readonly value: ValueId };

/**
 * A field of a call's context, read from the function around it providing it (§6.1; checked-body.ts
 * `provisionsAt`), which the call's context is filled with by name.
 */
export interface ProvidedField {
  readonly name: string;
  readonly value: ValueId;
}

/** A block of a flow function, by its position in `FlowFunction.blocks`; the entry is 0. */
export type BlockId = number;

/**
 * What a value is: a variable the body declares (a parameter, a name a pattern or a loop binds, a
 * local function), named by its declaring name and living in a cell when checking says so; a
 * top-level constant, extern constant or context constant; or a temporary, the value of `site`.
 * A type is undefined where checking recorded none, in code it found a mistake in.
 */
export type FlowValue =
  | {
      readonly kind: 'variable';
      readonly entity: VariableEntity;
      readonly type: Type | undefined;
      readonly inCell: boolean;
    }
  | { readonly kind: 'global'; readonly entity: VariableEntity; readonly type: Type | undefined }
  | { readonly kind: 'temporary'; readonly site: NodeOf<string>; readonly type: Type | undefined };

/**
 * A part of a value an operation reads or a place reaches: a part a pattern or a target reads
 * (`PartStep`: a tuple element by position, a field by name, a variant's field, a union's member,
 * an array's items), the value behind a handle (`*x`, `x->f`), the value inside an optional where
 * it isn't `none` (§10.4), what a future gives once it has settled (§15.4), the field `key`, a key of
 * several names, names, the field a trait requires of a value of `on`, whose own type meets it with
 * a field it stores or a getter (§8.2): on an `any` value read through its dispatch, on a type
 * known only per instantiation as each instantiation reads it; the next item of an array or `Map`
 * being built, which a write appends; or the element of an `Array` or a `Map` at `key`, a place of
 * its own (proposal 25B, rule 7; `elementSlotOf`), whose container kind its consumers read off the
 * container's type.
 */
export type Part =
  | { readonly kind: 'step'; readonly step: PartStep }
  | { readonly kind: 'required'; readonly on: Type; readonly required: RequiredField }
  | { readonly kind: 'behind' }
  | { readonly kind: 'inside' }
  | { readonly kind: 'given' }
  | { readonly kind: 'keyed'; readonly key: ValueId }
  | { readonly kind: 'item' }
  | { readonly kind: 'element'; readonly key: ValueId };

/** A part of a place, the expression reading it there, and the type it has there as stored. */
interface PlacePart {
  readonly part: Part;
  readonly site: Expression;
  readonly type: Type | undefined;
}

/** A place, as an assignment writes it or `&` passes it: a value, and the parts into it. */
export interface Place {
  readonly root: ValueId;
  readonly path: readonly PlacePart[];
  /** The expression naming the place; its root's name, where a variable is its root. */
  readonly site: Expression;
  readonly name: Identifier | undefined;
}

/** What a call passes for one of its parameters: a value, or a place by `&`. */
export type Argument =
  | { readonly kind: 'value'; readonly value: ValueId }
  | { readonly kind: 'place'; readonly place: Place };

/**
 * What a `make` makes, of its parts in order: a struct, each part the field `fields` names (a
 * literal's in declaration order, then a comprehension's, one per pass, none for a pass visiting
 * no field, and a leading spread's value giving the fields known only per instantiation, at
 * `rest`), put behind a new handle by `new S{…}`; a tuple; an array of its items, a `Map` of its
 * entries' keys and values, either holding every item of the collections at `spreads` among them
 * (§6.1); the `variant`-th variant of the enum `type` (its fields in order); a closure of a nested
 * function and the values it captures; or a function named as a value, which `call` runs.
 */
type Made =
  | {
      readonly kind: 'struct' | 'handle';
      readonly fields: readonly (string | undefined)[];
      /** The part giving every field no other names, known per instantiation (§5.2). */
      readonly rest?: number;
    }
  | { readonly kind: 'tuple' }
  | { readonly kind: 'array' | 'map'; readonly spreads: readonly number[] }
  | { readonly kind: 'variant'; readonly type: Type; readonly variant: number }
  | { readonly kind: 'closure'; readonly function: FlowFunction }
  | { readonly kind: 'function'; readonly call: ResolvedCall };

/**
 * What a `compute` computes, of its operands: a constant (a literal, `Unit`, an offset, a condition
 * checking decided), the built-in `==` of two, `!=` `negated`, `not` of a `Bool`, whether a
 * `op_compare`'s result is in `relation`, or the one value its type holds (`typeValue`): a member
 * parameter over literal types, one literal per instantiation (§8.1), named as a value, or a field
 * loop's key in its pass over the fields not known yet, the name of each field it visits (§11.2);
 * or the prelude's `annotation` called with its type arguments, the annotation `annotation` asked of
 * the struct `subject`'s field or of its declaration (`AnnotationTarget`), decided per
 * instantiation (§5.5).
 */
export type Computation =
  | { readonly kind: 'constant'; readonly form: ConstantForm }
  | { readonly kind: 'equal'; readonly negated: boolean }
  | { readonly kind: 'not' }
  | { readonly kind: 'order'; readonly relation: Relation }
  | { readonly kind: 'typeValue' }
  | AnnotationQuery;

/** A call of the prelude's `annotation`: the annotation `annotation` asked of `subject`'s `target`. */
export interface AnnotationQuery {
  readonly kind: 'annotation';
  readonly annotation: Type;
  readonly subject: Type;
  readonly target: AnnotationTarget;
}

/** What of its struct an `annotation` call asks of: the field its key names, or the declaration. */
type AnnotationTarget =
  | { readonly kind: 'field'; readonly key: Type }
  | { readonly kind: 'declaration' };

/**
 * An operation, at the node it runs for.
 *
 * - `compute`: a value the language computes from its operands, holding none of them
 *   (`Computation`).
 * - `make`: a value holding `parts` (`Made`).
 * - `copy`: `from` bound to `into`, converted as `fit` says where checking fitted it to `into`'s
 *   type; into whichever field a key naming several gives (`intoKeyedField`), each field's own way,
 *   `into` of the type of the place the key names.
 * - `read`: a part of `from`.
 * - `write`: `value` written into the part `place` reaches; into an array's or a `Map`'s `item`,
 *   appended to it.
 * - `call`: a resolved call, written or implicit (`role`), its arguments by value or by `&`.
 * - `callValue`: a call of a function value, its arguments in its parameters' order, those at
 *   `spreads` a pack's tuple spread as its elements (§8.1).
 * - `suspend`: an `await` or an awaiting `select`, waiting until one of the futures it awaits
 *   settles; what each gives is read from it (`given`).
 * - `keep`: what `values` hold, kept past the scope ending here until `until` ends (§16).
 * - `release`: the end of values: a scope's variables, a construct's temporaries, or a `drop`'s;
 *   and of the reads of variables at a name the construct made (`namedReads`).
 * - `unknown`: code checking found a mistake in: its operands run, and what it gives is unknown.
 */
export type Operation = { readonly site: NodeOf<string> } & (
  | {
      readonly op: 'compute';
      readonly into: ValueId;
      readonly computation: Computation;
      readonly operands: readonly ValueId[];
    }
  | {
      readonly op: 'make';
      readonly into: ValueId;
      readonly made: Made;
      readonly parts: readonly ValueId[];
    }
  | {
      readonly op: 'copy';
      readonly into: ValueId;
      readonly from: ValueId;
      readonly fit: WrittenFit | undefined;
    }
  | { readonly op: 'read'; readonly into: ValueId; readonly from: ValueId; readonly part: Part }
  | { readonly op: 'write'; readonly place: Place; readonly value: ValueId }
  | {
      readonly op: 'call';
      readonly into: ValueId;
      readonly call: ResolvedCall;
      readonly role: ImplicitRole | undefined;
      readonly arguments: readonly Argument[];
      readonly context: ContextFill;
    }
  | {
      readonly op: 'callValue';
      readonly into: ValueId;
      readonly callee: ValueId;
      readonly arguments: readonly Argument[];
      readonly context: ContextFill;
      readonly spreads: readonly number[];
      /**
       * Whether the callee may be an async function, whose frame holds what it is given: its type
       * gives a future, which tells no async function from a plain one giving a future.
       */
      readonly async: boolean;
    }
  | { readonly op: 'suspend'; readonly site: Await | Select; readonly awaited: readonly ValueId[] }
  | {
      readonly op: 'release';
      readonly values: readonly ValueId[];
      readonly namedReads: readonly ValueId[];
      readonly reason: 'end' | 'drop';
    }
  | { readonly op: 'unknown'; readonly into: ValueId; readonly operands: readonly ValueId[] }
);

/** The operation of `Op`. */
export type OperationOf<Op extends Operation['op']> = Extract<Operation, { readonly op: Op }>;

/**
 * What a branch tests, which says what each block it goes to is for:
 *
 * - `condition`: a `Bool`, going to `[true, false]`.
 * - `present`: whether an optional holds a value (§10.4), going to `[present, none]`.
 * - `is`: whether a value holds what `test` asks, going to `[holds, fails]`.
 * - `fieldPass`: the top of the field loop `header` heads (§11.2), going past the loop, then to each
 *   pass `passesOf(header)` gives, in its order, the field each visits in `fields` (none for the
 *   pass of the fields not known yet, or of no field); each pass runs once per field it visits,
 *   an instantiation's in field order (§5.2).
 * - `select`: which of a `select`'s cases goes on (§15.4), going to each case's, then to its `else`;
 *   each case waits on its future in `futures`, which its `onAwait` was handed, and `holds` the
 *   temporaries its awaitable computed, which it releases where it loses, and the scope around the
 *   `select` releases where it doesn't.
 * - `transient`: whether a call this one is nested in, of the same function, shares its transient
 *   `variable` (§7.1), going to `[shared, unmade]`: where it does, `variable` holds that call's
 *   value, which no operation of this function wrote; where it doesn't, the declaration's
 *   initializer makes it.
 * - `unknown`: a test checking found a mistake in, which may go either way.
 */
export type BranchTest =
  | { readonly kind: 'condition' | 'present'; readonly value: ValueId }
  | { readonly kind: 'is'; readonly value: ValueId; readonly test: TypeTest }
  | {
      readonly kind: 'fieldPass';
      readonly header: FieldLoopHeader;
      readonly fields: readonly (string | undefined)[];
    }
  | {
      readonly kind: 'select';
      readonly node: Select;
      readonly futures: readonly ValueId[];
      readonly holds: readonly (readonly ValueId[])[];
    }
  | { readonly kind: 'transient'; readonly variable: ValueId }
  | { readonly kind: 'unknown' };

/**
 * How a block ends: going on to one block, to one of several as `test` decides, returning `value`
 * from the function, or stopping, where no path goes on (a `panic`, a value of `Never`).
 */
export type Exit =
  | { readonly kind: 'goto'; readonly to: BlockId }
  | { readonly kind: 'branch'; readonly test: BranchTest; readonly to: readonly BlockId[] }
  | { readonly kind: 'return'; readonly value: ValueId | undefined; readonly site: NodeOf<string> }
  | { readonly kind: 'stop' };

export interface FlowBlock {
  readonly operations: readonly Operation[];
  readonly exit: Exit;
}

/**
 * A function's flow: its body's root, the values it takes as arguments and captures, in order,
 * the variable its own name is inside it (a local `fn`'s or a named lambda's: the closure it runs
 * as, §6.4), every value it names, and its blocks, the entry first.
 */
export interface FlowFunction {
  readonly root: SyntaxNode;
  readonly parameters: readonly ValueId[];
  readonly captures: readonly ValueId[];
  readonly self: ValueId | undefined;
  readonly values: readonly FlowValue[];
  readonly blocks: readonly FlowBlock[];
}
