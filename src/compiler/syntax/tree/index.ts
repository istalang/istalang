/**
 * The whole node vocabulary: SyntaxNode, every node kind, and SyntaxTree. Traversal derived from it
 * is in traversal.ts.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { SourceText } from '../../../foundation/text/source-text.ts';
import type { FunctionDeclaration } from '../declarations/functions.ts';
import type { Declaration, DeclarationPart, Module } from '../declarations/index.ts';
import type { Expression, ExpressionPart } from '../expressions/index.ts';
import type { Annotation } from '../items.ts';
import type { Pattern, PatternPart } from '../patterns/index.ts';
import type { Block, Statement } from '../statements/index.ts';
import type { Comment, RegexToken } from '../tokens/index.ts';
import type { TypeNode, TypePart } from '../types/index.ts';
import type { Identifier, Invalid, Missing } from './node.ts';
import type { SegmentBases } from './positions.ts';

export type SyntaxNode =
  | Identifier
  | Missing
  | Invalid
  | Expression
  | ExpressionPart
  | TypeNode
  | TypePart
  | Pattern
  | PatternPart
  | Statement
  | Block
  | Declaration
  | DeclarationPart
  | Module
  | Annotation;

/**
 * What parsing one source file yields: its module, the body of each function that has one, where
 * each segment of its text starts (positions.ts), its comments, and the diagnostics of scanning
 * and parsing it, in that order. Later phases need nothing else from the syntax of a file. Bodies
 * are read through `bodyOf`, and text positions through `spanIn`.
 */
export interface SyntaxTree extends SegmentBases {
  /** The scanner's selected slash literals, in source order, including those in interpolations. */
  readonly regexes: readonly RegexToken[];
  readonly source: SourceText;
  readonly root: Module;
  readonly bodies: ReadonlyMap<FunctionDeclaration, Block>;
  readonly comments: readonly Comment[];
  readonly diagnostics: readonly Diagnostic[];
}

/**
 * What a walk reads of a tree beyond its nodes: the body of each function, from the tree or from a
 * reader recording what it reads (the checker's `blockOf`).
 */
export interface TreeBodies {
  readonly bodies: Pick<SyntaxTree['bodies'], 'get'>;
}

/** What placing a node in the text reads of its tree: the bodies under it and the segments. */
export type TreePlaces = Pick<SyntaxTree, 'bodies' | 'bases'>;

/** The body of `declaration`, a function of `tree`; undefined for one written without a body. */
export function bodyOf(tree: TreeBodies, declaration: FunctionDeclaration): Block | undefined {
  return tree.bodies.get(declaration);
}

/** Whether a field value is a node, as opposed to a primitive, a span or undefined. */
export function isNode(value: unknown): value is SyntaxNode {
  return typeof value === 'object' && value !== null && 'kind' in value && 'span' in value;
}
