/**
 * A body's flow holds everything checking recorded of it (../../surface/flow/flow-ir.ts): over
 * every corpus program and spec example, each expression checking typed has a value at its node, or
 * at the node it stands for (`standsFor`), or is part of a place the flow writes or passes by `&`;
 * and each call the body makes, written or implicit, is a call of the flow, or a function it names
 * as a value; and a program checking accepts runs no code of unknown value, tests nothing it can't
 * tell, and computes no value of no type. Its every body is swept: functions', defaults', and
 * constants' initializers. Four calls checking records are never made: the prelude's `annotation`,
 * whose answer the flow computes (§5.5), the `op_index` of an element an assignment writes with
 * `op_setIndex` alone, the `op_index` of an `Array`'s or a `Map`'s element a place reaches, a place
 * of its own (build/places.ts), and an array pattern's item or rest no test or binding reads, as a
 * wildcard's.
 */

import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../../../test/conformance/harness/tree.ts';
import { isError } from '../../../../foundation/diagnostics/diagnostic.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnoseModule } from '../../../compile.ts';
import { cleanModuleExamples } from '../../../parser/clean-examples.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { placePath } from '../../../syntax/expressions/access/places.ts';
import { calledName } from '../../../syntax/expressions/calls/readings.ts';
import { defaultValuesOf } from '../../../syntax/expressions/closures/parameters.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { Block } from '../../../syntax/statements/index.ts';
import { tailExpressionOf } from '../../../syntax/statements/readings.ts';
import { bodyOf, type SyntaxNode, type SyntaxTree } from '../../../syntax/tree/index.ts';
import { spanIn } from '../../../syntax/tree/positions.ts';
import type { Checker } from '../../check.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import { checkedChildrenOf, isSugar } from '../../surface/body/sugars.ts';
import type { MadeCall } from '../../surface/calls/call-walks.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { annotationQueryOf } from '../../surface/declared/annotations/annotation-answers.ts';
import type { FlowFunction, FlowValue, Operation, Place } from '../../surface/flow/flow-ir.ts';
import type { CheckedPattern } from '../../surface/patterns/checked-pattern.ts';
import type { PartStep } from '../../surface/patterns/checked-steps.ts';
import { checkProgram } from '../../wiring/program/program-checking.ts';

const programs = [
  ...runPrograms.map(({ name, text }) => ({ name, text })),
  ...cleanModuleExamples.map((example) => ({
    name: `${example.document}:${example.line}`,
    text: example.code,
  })),
];

/** A function's local functions' bodies, which its tree holds apart. */
type Local = (node: FunctionDeclaration) => Block | undefined;

/** What a flow and the flows it makes hold. */
interface Held {
  /** The nodes their temporaries are of, and the nodes of the places they name. */
  readonly nodes: Set<unknown>;
  readonly calls: Set<ResolvedCall>;
  /** The elements written with `op_setIndex`. */
  readonly written: Set<unknown>;
  /** The elements places reach as places of their own. */
  readonly slots: Set<unknown>;
  /** The `annotation` calls whose answers it computes. */
  readonly answered: Set<unknown>;
  /** Where code checking found a mistake in runs, which a program it accepts has none of. */
  readonly unknown: SyntaxNode[];
  /** Values of no type, which a program checking accepts has none of. */
  readonly untyped: FlowValue[];
}

/** Where `value` stands: a temporary's node, a variable's or a global's declaring name. */
function siteOf(value: FlowValue): SyntaxNode {
  return value.kind === 'temporary' ? (value.site as SyntaxNode) : value.entity.name;
}

/** What `flow` and the flows it makes hold, added to `held`. */
function heldBy(flow: FlowFunction, held: Held): Held {
  for (const value of flow.values) {
    if (value.kind === 'temporary') {
      held.nodes.add(value.site);
    }
    if (value.type === undefined) {
      held.untyped.push(value);
    }
  }
  for (const { operations, exit } of flow.blocks) {
    for (const operation of operations) {
      holdOperation(operation, held);
    }
    if (exit.kind === 'branch' && exit.test.kind === 'unknown') {
      held.unknown.push(flow.root);
    }
  }
  return held;
}

function holdOperation(operation: Operation, held: Held): void {
  for (const place of placesOf(operation)) {
    holdPlace(place, held);
  }
  if (operation.op === 'unknown') {
    held.unknown.push(operation.site as SyntaxNode);
  }
  if (operation.op === 'compute' && operation.computation.kind === 'annotation') {
    held.answered.add(operation.site);
  }
  if (operation.op === 'call') {
    held.calls.add(operation.call);
    if (operation.role === 'write') {
      held.written.add(operation.site);
    }
  } else if (operation.op === 'make' && operation.made.kind === 'function') {
    held.calls.add(operation.made.call);
  } else if (operation.op === 'make' && operation.made.kind === 'closure') {
    heldBy(operation.made.function, held);
  }
}

function placesOf(operation: Operation): readonly Place[] {
  if (operation.op === 'write') {
    return [operation.place];
  }
  const passed = operation.op === 'call' || operation.op === 'callValue' ? operation.arguments : [];
  return passed.flatMap((argument) => (argument.kind === 'place' ? [argument.place] : []));
}

/** A place's nodes: the expression naming it and each target down to its root, parentheses too. */
function holdPlace(place: Place, held: Held): void {
  for (const { part, site } of place.path) {
    if (part.kind === 'element') {
      held.slots.add(site);
    }
  }
  const { root } = placePath(place.site);
  let node: Expression = place.site;
  held.nodes.add(node);
  while (node !== root) {
    node =
      node.kind === 'Parenthesized' ? node.expression : (node as { target: Expression }).target;
    held.nodes.add(node);
  }
}

/**
 * A function's body as checked, its local functions' too, walked node by node, a sugar's core in
 * its place.
 */
function walk(
  root: SyntaxNode,
  { local, body }: { readonly local: Local; readonly body: CheckedBody },
  visit: (node: SyntaxNode) => void,
): void {
  visit(root);
  const nested = root.kind === 'FunctionDeclaration' ? local(root) : undefined;
  const children = checkedChildrenOf(root, body.coreOf);
  for (const child of [...children, ...(nested === undefined ? [] : [nested])]) {
    walk(child, { local, body }, visit);
  }
}

/** The callees under `root`: the names of the functions resolved calls call. */
function calleesUnder(body: CheckedBody, root: SyntaxNode, local: Local): ReadonlySet<unknown> {
  const callees = new Set<unknown>();
  walk(root, { local, body }, (node) => {
    if (node.kind === 'Call' && body.resolved.has(node)) {
      const callee = calledName(node);
      callees.add(callee);
      callees.add(callee.kind === 'TypeApplication' ? callee.target : callee);
    }
  });
  return callees;
}

/** The roles of the array reads the patterns under `root` make, by site. */
function arrayReadsUnder(body: CheckedBody, root: SyntaxNode, local: Local) {
  const reads = new Map<unknown, Set<string>>();
  const note = (path: readonly PartStep[]) => {
    for (const step of path) {
      if (typeof step === 'object' && 'site' in step) {
        reads.set(step.site, new Set([...(reads.get(step.site) ?? []), step.kind]));
      }
    }
  };
  const noteAll = (pattern: CheckedPattern): void => {
    for (const binding of pattern.bindings) {
      note(binding.path);
    }
    for (const test of pattern.tests) {
      if (test.kind === 'or') {
        test.alternatives.forEach(noteAll);
      } else if (test.kind !== 'never') {
        note(test.path);
      }
    }
  };
  walk(root, { local, body }, (node) => {
    const pattern = node.kind === 'MatchCase' || node.kind === 'Is' ? node.pattern : undefined;
    const checked = pattern === undefined ? undefined : body.patternOf(pattern);
    if (checked !== undefined) {
      noteAll(checked);
    }
  });
  return reads;
}

/** Whether a call checking recorded is one never made (this file's banner). */
function neverMade(body: CheckedBody, root: SyntaxNode, local: Local, held: Held) {
  const reads = arrayReadsUnder(body, root, local);
  return ({ site, call }: MadeCall) =>
    ((held.written.has(site) || held.slots.has(site)) &&
      body.resolved.get(site as never) === call) ||
    (['item', 'rest'] as const).some(
      (role) => body.implicitCallOf(site, role) === call && reads.get(site)?.has(role) !== true,
    );
}

/**
 * The nodes whose value `node` gives, where it stands for another: parentheses' and an upcast's
 * expression, fitted to the upcast's type, a block expression's block or its tail, a sugar's core.
 */
function standsFor(body: CheckedBody, node: SyntaxNode): readonly SyntaxNode[] {
  const expression = node as Expression;
  if (expression.kind === 'Parenthesized' || expression.kind === 'Upcast') {
    return [expression.expression];
  }
  if (expression.kind === 'BlockExpression') {
    const tail = tailExpressionOf(expression.block);
    return tail === undefined ? [expression.block] : [expression.block, tail];
  }
  const core = isSugar(expression) ? body.coreOf(expression) : undefined;
  return core === undefined ? [] : [core];
}

/** What `flow` misses of what checking recorded of `body`, whose block is `root`. */
function missedBy(
  flows: readonly FlowFunction[],
  { body, roots }: { readonly body: CheckedBody; readonly roots: readonly SyntaxNode[] },
  context: {
    readonly local: Local;
    readonly textOf: (node: SyntaxNode) => string;
    readonly checker: Checker;
    readonly clean: boolean;
  },
): readonly string[] {
  const { local, textOf, checker } = context;
  const held: Held = {
    nodes: new Set(),
    calls: new Set(),
    slots: new Set(),
    answered: new Set(),
    written: new Set(),
    unknown: [],
    untyped: [],
  };
  for (const flow of flows) {
    heldBy(flow, held);
  }
  const missing: string[] = [];
  for (const root of roots) {
    const callees = calleesUnder(body, root, local);
    const hasValue = (node: SyntaxNode): boolean =>
      held.nodes.has(node) || standsFor(body, node).some(hasValue);
    walk(root, { local, body }, (node) => {
      const typed = body.typeOf(node as Expression) !== undefined;
      if (typed && !callees.has(node) && !hasValue(node)) {
        missing.push(`no value of ${textOf(node)}`);
      }
    });
  }
  const neverMadeIn = roots.map((root) => neverMade(body, root, local, held));
  // By its function, not by the call `resolved` holds: a field loop records one per pass.
  const isAnswered = ({ site, call }: MadeCall) =>
    held.answered.has(site) && annotationQueryOf(checker, call) !== undefined;
  for (const made of body.madeCalls()) {
    const accounted =
      held.calls.has(made.call) ||
      isAnswered(made) ||
      neverMadeIn.some((isNeverMade) => isNeverMade(made));
    if (!accounted) {
      missing.push(
        `no call of ${made.call.function.name.text} at ${textOf(made.site as SyntaxNode)}`,
      );
    }
  }
  if (context.clean) {
    missing.push(...held.unknown.map((site) => `an unknown value at ${textOf(site)}`));
    missing.push(...held.untyped.map((value) => `an untyped value at ${textOf(siteOf(value))}`));
  }
  return missing;
}

/**
 * A body checking checked, and the roots its flows start at: a function's block, each of its
 * defaults, a constant's initializer.
 */
interface Rooted {
  readonly body: CheckedBody;
  readonly roots: readonly (Block | Expression)[];
}

/**
 * Every body of `tree`'s module: each function's, its fields functions' among them, and their
 * defaults, each default a root of its own; each constant's and context constant's initializer.
 */
function rootsOf(checker: Checker, tree: SyntaxTree): readonly Rooted[] {
  const functions = functionsOf(tree.root).flatMap((declaration): Rooted[] => {
    const body = checker.bodyOf(declaration);
    const block = bodyOf(tree, declaration);
    const own = body === undefined || block === undefined ? [] : [{ body, roots: [block] }];
    const defaults = checker.defaultsOf(declaration);
    const values = defaultValuesOf(declaration.parameters);
    return [...own, ...(defaults === undefined ? [] : [{ body: defaults, roots: values }])];
  });
  const constants = tree.root.items.flatMap((item): Rooted[] => {
    if (item.kind === 'VariableDeclaration') {
      const body = checker.constantBodyOf(item);
      return body === undefined ? [] : [{ body, roots: [item.initializer] }];
    }
    if (item.kind === 'ContextConstantDeclaration') {
      const body = checker.contextConstants.bodyOf(item);
      return [{ body, roots: [item.initializer] }];
    }
    return [];
  });
  return [...functions, ...constants];
}

/** A loaded module's tree; every program here loads its `main`. */
function treeOf(module: { readonly tree: SyntaxTree } | undefined): SyntaxTree {
  if (module === undefined) {
    throw new Error('The program has no main module.');
  }
  return module.tree;
}

describe("a body's flow", () => {
  it.each(programs)('holds what checking recorded of $name', ({ text }) => {
    const program = stdProgramOf({ main: text });
    const checker = checkProgram(program);
    const module = idOf('main');
    const tree = treeOf(program.modules.get(module));
    const local: Local = (declaration) => bodyOf(tree, declaration);
    const textOf = (node: SyntaxNode) => {
      const { start, end } = spanIn(tree, node.span);
      return `${node.kind} ${text.slice(start, end).slice(0, 40)}`;
    };
    const clean = !diagnoseModule(program, module).diagnostics.some(isError);
    const missing = rootsOf(checker, tree).flatMap(({ body, roots }) => {
      const flows = roots.map((root) => body.flowOf(root, checker));
      return missedBy(flows, { body, roots }, { local, textOf, checker, clean });
    });
    expect(missing).toEqual([]);
  });
});
