/**
 * What the `nodes` grain's tests share (proposal 25B, rule 5): a function's summary, of a test's
 * source or of the std, written one item a line in a stable order, its inputs by their names.
 */

import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { functionsOf } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { traitBoundText, typeText } from '../../types/text/type-text.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { type Input, type InvokedInput, isFunctionValueInput } from './input.ts';
import type { GivenValue } from './summaries/summary-items.ts';

/** A checker of `main`, checked, which must check. */
function checkedMain(main: string): ProgramChecker {
  const checker = new ProgramChecker(stdProgramOf({ main }));
  const errors = checker.diagnosticsOf(idOf('main')).filter(({ severity }) => severity === 'error');
  if (errors.length > 0) {
    throw new Error(
      `The program doesn't check: ${errors.map(({ message }) => message).join('; ')}`,
    );
  }
  return checker;
}

/** The `nodes` grain's summary of `main`'s function `name`, written (`summaryLines`). */
export function copiesOf(main: string, name: string): readonly string[] {
  const checker = checkedMain(main);
  const items = checker.inputs.itemsOf(idOf('main'));
  const declaration = functionsOf({ items }).find((each) => each.name.text === name);
  if (declaration === undefined) {
    throw new Error(`No function ${name} in main.`);
  }
  return summaryLines(checker, declaration);
}

/**
 * The `nodes` grain's summary of the std function `name` on `receiver`: the type its first
 * parameter's is written starting with, or the type a static function is declared on
 * (`Inbox.create`), written (`summaryLines`).
 */
export function stdCopiesOf(name: string, receiver: string): readonly string[] {
  const checker = checkedMain('');
  const onReceiver = (each: FunctionDeclaration) =>
    each.owner === undefined
      ? typeText(checker.parametersOf(each)[0]?.type ?? { kind: 'error' }).startsWith(receiver)
      : each.owner.text === receiver;
  const declaration = checker.inputs
    .modules()
    .filter((module) => checker.isStd(module))
    .flatMap((module) => functionsOf({ items: checker.inputs.itemsOf(module) }))
    .find((each) => each.name.text === name && onReceiver(each));
  if (declaration === undefined) {
    throw new Error(`No std function ${name} on ${receiver}.`);
  }
  return summaryLines(checker, declaration);
}

/** `declaration`'s `nodes` grain summary, one item a line, sorted, its inputs by name. */
function summaryLines(
  checker: ProgramChecker,
  declaration: FunctionDeclaration,
): readonly string[] {
  const summary = checker.lifetimes.summaryOf(declaration);
  const names = checker.parametersOf(declaration).map(({ node }) => node.name?.text ?? '_');
  const input = (each: Input): string => inputName(each, names);
  return [
    ...valueLines('result', summary.result, input),
    ...valueLines('gives', summary.gives, input),
    ...summary.effects.map(
      ({ from, to, inside }) => `keeps ${input(to)} in ${input(from)}${inside ? ' inside' : ''}`,
    ),
    ...summary.opens.map((each) => `opens ${input(each.input)} ${typeText(each.type)}`),
    ...summary.writes.map((each) => `writes ${input(each.input)} ${typeText(each.type)}`),
    ...summary.reassigns.map((each) => `reassigns ${input(each)}`),
    ...summary.invocations.flatMap(({ of, arguments: given }) =>
      given.flatMap((value, position) =>
        valueLines(`calls ${invokedName(of, names)} with #${position}`, value, input),
      ),
    ),
  ].sort((first, second) => first.localeCompare(second));
}

function valueLines(
  label: string,
  value: GivenValue,
  input: (each: Input) => string,
): readonly string[] {
  return [
    ...value.relations.map(
      ({ input: each, relation, ofState }) =>
        `${label} ${relation} ${input(each)}${ofState ? ', of its state' : ''}`,
    ),
    ...[...(value.parts ?? [])].flatMap(([key, part]) => valueLines(`${label}${key}`, part, input)),
  ];
}

/** An input by the names a test reads: a parameter's own, a part after its whole. */
function inputName(input: Input, names: readonly string[]): string {
  switch (input.kind) {
    case 'parameter':
      return names[input.index] ?? `#${input.index}`;
    case 'invocation':
      return `${invokedName(input.of, names)}()`;
    case 'path':
      return `${inputName(input.of, names)}${input.key.startsWith('.') ? '' : '/'}${input.key}`;
    case 'global':
      return input.entity.name.text;
    case 'capture':
    case 'cell':
      return `${input.kind}#${input.index}`;
    default:
      return input.kind;
  }
}

/** A function input by the names a test reads: a parameter's own, a witness by its function's. */
function invokedName(of: InvokedInput, names: readonly string[]): string {
  if (isFunctionValueInput(of)) {
    return inputName(of, names);
  }
  const { on, traitBound, member } = of.requirement;
  return `${on.name.text}: ${traitBoundText(traitBound)} #${member}`;
}
