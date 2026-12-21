/**
 * The parameters no text declares: a block's `it` (§6.5), and the `__context` every function and
 * lambda holds its context in (§6.1); and which parameters, those or the names a context binds, no
 * text declares.
 *
 * A function's `__context` is binding's, not the parser's: whether it takes one, and its type, are
 * the checker's to decide (a written clause, what its body needs, or the type a lambda is expected
 * as), so every function has its holder and frames see one shape whatever decides it. It binds a
 * written clause's `as` name to the whole, and else each field its braces name, bare; and
 * `__caller` in every function that may hold it (`mayHoldCaller`), whether or not its body reads it,
 * since a read is what makes the checker give it one (§6.1). A shape's or a type parameter's fields
 * are not known to binding, so such a clause binds them only through `as`, and provides them to its
 * calls all the same. Its nodes are empty, past its clause or its written parameters: an empty node
 * holds no offset (syntax/tree/traversal.ts `nodesAt`), so nothing at a position finds it.
 */

import {
  callerParameter,
  contextParameter,
} from '../../../foundation/language/well-known/index.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { BlockLambda } from '../../syntax/expressions/closures/lambdas.ts';
import type {
  ContextTaker,
  UnwrittenParameter,
} from '../../syntax/expressions/closures/unwritten-parameters.ts';
import type { StructPattern } from '../../syntax/patterns/structs.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { endOf, startOf } from '../../syntax/tree/span-order.ts';
import type { UsingClause } from '../../syntax/types/signatures.ts';
import type { Entity } from './index.ts';
import type { VariableEntity } from './variables.ts';

/**
 * A parameter of `taker` no text declares, at `span`, named `name` where it binds one: a block's
 * `it` where the function type it is expected as takes exactly one, else one it ignores, named
 * nothing (§6.5); or a `__context` (the banner), binding `pattern`.
 */
export function unwrittenParameter(
  taker: ContextTaker,
  name: Identifier | undefined,
  {
    span = startOf(taker.span),
    pattern,
  }: { readonly span?: AnchoredSpan; readonly pattern?: StructPattern | undefined } = {},
): UnwrittenParameter {
  return {
    kind: 'UnwrittenParameter',
    span,
    function: taker,
    name,
    pattern,
    type: undefined,
    defaultValue: undefined,
    isRest: false,
  };
}

/**
 * The variable a block lambda's `it` declares (§6.5), where the function type it is expected as
 * takes exactly one parameter, which the checker decides. Nothing binds a use of `it` to it by
 * scope; the checker does.
 */
export function implicitParameterEntity(module: ModuleId, block: BlockLambda): VariableEntity {
  return memo(implicitParameters, block, () => {
    const name: Identifier = {
      kind: 'Identifier',
      span: startOf(block.span),
      text: implicitParameterName,
    };
    return { kind: 'variable', module, name, owner: unwrittenParameter(block, name) };
  });
}

const implicitParameterName = 'it';

/**
 * The variable holding the `__context` of `taker` (the banner), named by its clause's `as` name,
 * else by no text. Whether the function takes a context at all is the checker's to decide.
 */
export function contextEntity(module: ModuleId, taker: ContextTaker): ContextEntity {
  return memo(contexts, taker, () => {
    const { using } = taker;
    const span = endOf(using?.span ?? headEndOf(taker));
    const name: Identifier = {
      kind: 'Identifier',
      span,
      text: using?.alias?.text ?? contextParameter,
    };
    const bound = [...boundFieldsOf(using), ...(mayHoldCaller(taker) ? [callerParameter] : [])];
    const pattern = bound.length === 0 ? undefined : fieldsPattern(span, bound);
    return {
      kind: 'variable',
      module,
      name,
      owner: unwrittenParameter(taker, name, { span, pattern }),
    };
  });
}

const contexts = new WeakMap<ContextTaker, ContextEntity>();

/**
 * Where `taker`'s head ends but for its clause, which a `__context` stands past where none is
 * written: its last written parameter, else a function's name, else a lambda's start.
 */
function headEndOf(taker: ContextTaker): AnchoredSpan {
  const last =
    taker.parameters.at(-1) ?? (taker.kind === 'FunctionDeclaration' ? taker.name : undefined);
  return last?.span ?? startOf(taker.span);
}

/** The variable holding a function's `__context`, declared by the parameter no text writes. */
export type ContextEntity = VariableEntity & { readonly owner: UnwrittenParameter };

/**
 * Whether `taker`'s context may hold `__caller` (§6.1): a module's function, a static, a method or
 * a trait's function. A local function or a lambda naming it reads its named function's, captured;
 * an extern's code is the host's.
 */
function mayHoldCaller(taker: ContextTaker): boolean {
  return taker.kind === 'FunctionDeclaration' && !taker.isExtern && !taker.isLocal;
}

/** The fields `using` binds bare: those its braces name, where it binds no `as` name. */
function boundFieldsOf(using: UsingClause | undefined): readonly string[] {
  if (using === undefined || using.alias !== undefined || using.shape.kind !== 'Fields') {
    return [];
  }
  // Each name once: a repeated one is the braces' to report, as a struct type's is.
  const names = using.shape.entries.flatMap((entry) =>
    entry.kind === 'FieldEntry' && entry.field.kind === 'Identifier' ? [entry.field.text] : [],
  );
  return [...new Set(names)];
}

/** The short struct pattern `{a, b}` binding each of `names`, empty at `span`. */
function fieldsPattern(span: AnchoredSpan, names: readonly string[]): StructPattern {
  return {
    kind: 'StructPattern',
    span,
    type: undefined,
    isShort: true,
    fields: names.map((text) => {
      const field: Identifier = { kind: 'Identifier', span, text };
      return { kind: 'BindFieldPattern', span, field, alias: undefined };
    }),
    rest: undefined,
  };
}

/** Whether `name` is `it`, which may name a block's parameter (§6.5). */
export function namesImplicitParameter(name: Identifier): boolean {
  return name.text === implicitParameterName;
}

const implicitParameters = new WeakMap<BlockLambda, VariableEntity>();

/**
 * Whether `entity` is a parameter no text declares, so no tool goes to or renames it: a block's
 * `it`, or a function's `__context` and a name its pattern binds, which it owns (§6.1).
 */
export function isImplicitParameter(entity: Entity): boolean {
  return entity.kind === 'variable' && entity.owner.kind === 'UnwrittenParameter';
}
