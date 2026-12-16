/**
 * Signature help at every argument of every call over the corpus and std modules, through the
 * protocol: a call resolved to a function shows it, its active parameter the one the call's
 * binding passes the argument to, a method's receiver aside; a call of a function value shows
 * its type, the argument's own parameter active.
 */

import { describe, expect, it } from 'vitest';
import { type SignatureHelp, SignatureHelpRequest } from 'vscode-languageserver/node';
import { checkProgram } from '../../../compiler/checker/check.ts';
import { parameterOfArgument } from '../../../compiler/checker/surface/calls/call-bindings.ts';
import { writtenFunctionOf } from '../../../compiler/checker/surface/calls/resolved-call.ts';
import { typeText } from '../../../compiler/checker/types/text/type-text.ts';
import { passingText } from '../../../compiler/checker/types/type/functions/passing.ts';
import { wellKnownArguments } from '../../../compiler/checker/types/type/well-known.ts';
import type { ModuleId } from '../../../compiler/program/module-ids.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import type { Call } from '../../../compiler/syntax/expressions/calls/index.ts';
import { calledName } from '../../../compiler/syntax/expressions/calls/readings.ts';
import type { Parameter } from '../../../compiler/syntax/expressions/closures/parameters.ts';
import { parameterWordsText } from '../../../compiler/syntax/tokens/words/parameter-words.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { wellKnown } from '../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { createSourceText } from '../../../foundation/text/source-text.ts';
import { textOf } from '../../../foundation/text/span.ts';
import { signatureOf } from '../../language-service/signatures/signatures.ts';
import {
  programDocuments as documents,
  corpusProgram as program,
  sharedCorpusClient,
} from '../corpus-client.test-kit.ts';
import { rangeOf } from '../locations.ts';
import { activeOf } from './signature-help.test-kit.ts';

const checker = checkProgram(program);

const client = sharedCorpusClient();

/**
 * What the active signature must be, at each written argument: its label's start, and the
 * parameter's.
 */
interface Active {
  readonly kind: 'active';
  readonly label: (label: string) => boolean;
  readonly parameter: (argument: number) => string | undefined;
}

/** A call a field loop's passes resolve to several functions: each one's signature, none active. */
interface NoneActive {
  readonly kind: 'none';
  readonly labels: readonly string[];
}

type Expected = Active | NoneActive;

function expectedAt(module: ModuleId, call: Call): Expected | undefined {
  const body = checker.lookup.bodyHolding(module, call);
  const calls = body?.callsAt(call) ?? [];
  const [resolved, ...others] = calls;
  if (others.length > 0) {
    return {
      kind: 'none',
      labels: calls.map((each) => signatureOf(checker, each.function).label),
    };
  }
  if (resolved !== undefined) {
    const bound = parameterOfArgument(resolved.binding);
    const receivers = resolved.receiver === undefined ? 0 : 1;
    // A call through an alias shows the alias, whose labels it is written with (§5.5).
    const written = writtenFunctionOf(resolved);
    const names = written.parameters.map((parameter) =>
      parameter.kind === 'Parameter'
        ? `${parameter.words === undefined ? '' : parameterWordsText(parameter.words)}${parameter.isRest ? '...' : ''}${boundText(module, parameter)}`
        : '',
    );
    return {
      kind: 'active',
      label: (label) => label.includes(`${written.name.text}`),
      parameter: (argument) => {
        const index = bound.get(argument + receivers);
        return index === undefined ? undefined : names[index];
      },
    };
  }
  const callee = body?.valueCalls.has(call) ? body.typeOf(calledName(call)) : undefined;
  const type =
    call.isOptional && callee
      ? wellKnownArguments(checker, wellKnown.optional, callee)?.[0]
      : callee;
  if (type?.kind !== 'function') {
    return undefined;
  }
  return {
    kind: 'active',
    // Spelled out, never as an alias the type was written through: help marks its parameters.
    label: (label) => label === typeText({ ...type, alias: undefined }),
    parameter: (argument) => {
      const slot = type.parameters[argument];
      return slot === undefined ? undefined : `${passingText(slot.passing)}${typeText(slot.type)}`;
    },
  };
}

const whitespace = /\s/u;

/**
 * How a parameter's label starts: its name and `:`; for one taking its argument apart (§6.1), its
 * pattern's first word as written, enough to tell which parameter is active, leaving how the label
 * lays a pattern out to signatures.ts's own tests.
 */
function boundText(module: ModuleId, parameter: Parameter): string {
  const { name, pattern } = parameter;
  if (pattern === undefined) {
    return `${name?.text}:`;
  }
  const { tree } = programModule(program, module);
  const [first = ''] = textOf(tree.source, spanIn(tree, pattern.span)).split(whitespace);
  return first;
}

/**
 * Where `help` at the written argument `argument` isn't what `expected` says; empty where it is.
 */
function mismatchOf(help: SignatureHelp | null, expected: Expected, argument: number): string {
  if (expected.kind === 'none') {
    const shown = help?.signatures.map((signature) => signature.label) ?? [];
    const fits =
      help?.activeSignature === undefined &&
      help?.activeParameter === null &&
      expected.labels.every((each) => shown.includes(each));
    return fits ? '' : `${JSON.stringify(help)} ≠ none active of ${expected.labels.join(', ')}`;
  }
  const { label, parameter } = activeOf(help);
  const wanted = expected.parameter(argument);
  const fits = expected.label(label) && (wanted === undefined || parameter.startsWith(wanted));
  return fits ? '' : `${label} [${parameter}] ≠ ${wanted}`;
}

describe('signature help over the corpus', () => {
  it.each(documents)('$name', async ({ uri, module, tree }) => {
    const asked = nodesUnder(tree, tree.root).flatMap((node) => {
      const expected = node.kind === 'Call' ? expectedAt(module, node) : undefined;
      return node.kind === 'Call' && expected !== undefined
        ? node.arguments.map((argument, index) => ({
            at: spanIn(tree, argument.span).start,
            index,
            expected,
          }))
        : [];
    });
    const wrong = await Promise.all(
      asked.map(async ({ at, index, expected }) => {
        const position = rangeOf(tree.source, { start: at, end: at }).start;
        const help = await client().connection.sendRequest(SignatureHelpRequest.type, {
          textDocument: { uri },
          position,
        });
        const mismatch = mismatchOf(help, expected, index);
        return mismatch === '' ? [] : [`${position.line}:${position.character} ${mismatch}`];
      }),
    );
    expect(wrong.flat()).toEqual([]);
  });

  it("marks none active where a field loop's passes call different functions", async () => {
    const [{ uri, tree } = unreachable('No corpus document.')] = documents.filter((each) =>
      each.uri.startsWith('file:'),
    );
    const text = [
      'struct Pair:',
      '  a: Int',
      '  b: String',
      'fn show(x: Int) -> Int: 1',
      'fn show(x: String) -> Int: 2',
      'fn f(p: Pair) -> Int:',
      '  let n = 0',
      '  for k, v in ...p:',
      '    n += show(v)',
      '  n',
      '',
    ].join('\n');
    const at = text.indexOf('show(v)') + 'show('.length;
    await client().change(uri, text);
    const help = await client().connection.sendRequest(SignatureHelpRequest.type, {
      textDocument: { uri },
      position: rangeOf(createSourceText(uri, text), { start: at, end: at }).start,
    });
    await client().change(uri, tree.source.text);
    const none: NoneActive = {
      kind: 'none',
      labels: ['fn show(x: Int) -> Int', 'fn show(x: String) -> Int'],
    };
    expect(mismatchOf(help, none, 0)).toBe('');
  });
});
