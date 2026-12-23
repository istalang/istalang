/** The flows of a function's code (flow-ir.ts), as the rules over a whole program ask for them. */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { FlowFunction } from './flow-ir.ts';

/** A default's flow, of the parameters before it, and its parameter's position. */
export interface DefaultFlow {
  readonly index: number;
  readonly flow: FlowFunction;
}

/** The flows of each function's code, the same objects while what they are built of stays. */
export interface FunctionFlows {
  /** The flow of a function's body, if it has one, as checking built it. */
  readonly bodyFlowOf: (declaration: FunctionDeclaration) => FlowFunction | undefined;
  /** The flows of the defaults a function's parameters or fields compute. */
  readonly defaultFlowsOf: (declaration: FunctionDeclaration) => readonly DefaultFlow[];
}
