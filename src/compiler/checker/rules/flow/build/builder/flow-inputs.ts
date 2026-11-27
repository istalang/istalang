/**
 * What a flow builder (flow-builder.ts) is built from and over: what building a body's flow reads,
 * the construct tables each construct adds through, and the optional chain being built.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../../syntax/declarations/functions.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { Block, Statement } from '../../../../../syntax/statements/index.ts';
import type { Invalid } from '../../../../../syntax/tree/node.ts';
import type { CheckedBody, FlowChecker } from '../../../../surface/body/checked-body.ts';
import type { BlockId, ValueId } from '../../../../surface/flow/flow-ir.ts';
import type { Type } from '../../../../types/type/index.ts';
import type { FlowBuilder } from './flow-builder.ts';

/**
 * What building a body's flow reads: what names bind to and the parameters of the functions it
 * calls, of the body's module; the bodies of the local functions it declares, which its tree holds
 * apart; and the body as checked.
 */
export interface FlowInputs {
  readonly checker: FlowChecker;
  readonly module: ModuleId;
  readonly localBodyOf: (declaration: FunctionDeclaration) => Block | undefined;
  /**
   * A type a call gives, written in the body's own type parameters, as the instantiation the body
   * is read through makes it; as it is, for a body read as checked.
   */
  readonly concrete: (type: Type) => Type;
  readonly body: CheckedBody;
}

/**
 * What each construct adds to a flow (../index.ts assembles them): an expression's value, as it
 * fits where it is used or as computed, a statement's operations, and a block's, with its tail's
 * value, as a scope of its own or as a function's own block, which its return ends.
 */
export interface Constructs {
  readonly expression: (builder: FlowBuilder, node: Expression) => ValueId;
  readonly unfitted: (builder: FlowBuilder, node: Expression) => ValueId;
  readonly statement: (builder: FlowBuilder, node: Statement | Invalid) => void;
  readonly block: (builder: FlowBuilder, node: Block) => ValueId;
  readonly functionBlock: (builder: FlowBuilder, node: Block) => ValueId;
}

/**
 * The optional chain (§10.4) whose links are being built: its links, the block its end meets at,
 * and the value it gives there, `none` where a link met none.
 */
export interface OpenChain {
  readonly links: ReadonlySet<Expression>;
  readonly end: BlockId;
  readonly result: ValueId;
}
