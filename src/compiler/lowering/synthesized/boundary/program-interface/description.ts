/**
 * What lowering knows of a program's interface (proposal 26 §7; definition/formats/interface.ts):
 * the signatures of the starts it listed and of the externs its host implements, each type as
 * keys spell it, structured, with the JSON Schema its codecs read and write, and the constants the
 * build exports, walked for their JSON (constant-export.ts). The build adds what lowering can't
 * know: the module's identity, each start's reach in the optimized Definition, the packages, and
 * each constant's leaves as its codecs wrote them.
 *
 * - Every host extern the program's modules declare is described; the build lists those its
 *   Definition holds, which are the ones some start reaches.
 * - A location is `<module>:<line>:<column>`, one-based, as a trace writes one.
 */

import type {
  InterfaceExtern,
  InterfaceStart,
  JsonSchema,
} from '../../../../../definition/formats/interface.ts';
import type { KeyType } from '../../../../../definition/keys/extern-key.ts';
import { keyTypeText } from '../../../../../definition/keys/extern-key.ts';
import type { Persistence } from '../../../../../foundation/language/well-known/marks.ts';
import { lineMapOf } from '../../../../../foundation/text/line-map.ts';
import {
  constantPlace,
  functionPlace,
} from '../../../../checker/surface/declared/checked-annotation.ts';
import { lambdaRunBy } from '../../../../checker/surface/declared/constant-form.ts';
import { awaitedOf } from '../../../../checker/types/type/functions/futures.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { programModule } from '../../../../program/modules.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ExternConstantDeclaration,
} from '../../../../syntax/declarations/index.ts';
import { writtenPart } from '../../../../syntax/expressions/literals/written-parts.ts';
import type { Annotatable } from '../../../../syntax/items.ts';
import type { NodeOf } from '../../../../syntax/tree/node.ts';
import { type AnchoredSpan, spanIn } from '../../../../syntax/tree/positions.ts';
import type { Lowering } from '../../../context.ts';
import { keyOf, keyType } from '../../../tables/keys/extern-keys.ts';
import { qualifiedNameOf } from '../../../tables/keys/names.ts';
import { runsOf, type Startable } from '../starts.ts';
import type {
  ConstantExport,
  ExportedJson,
  ExportProblem,
  LeavesAnchor,
} from './constant-export.ts';
import { JsonSchemas } from './json-schemas.ts';

/** A tool annotation, its value walked for its JSON. */
export interface DescribedAnnotation {
  readonly type: string;
  readonly json: ExportedJson;
}

/** An extern a host implements, described but for its annotations' JSON, filled by the build. */
export interface DescribedExtern extends Omit<InterfaceExtern, 'annotations'> {
  readonly annotations: readonly DescribedAnnotation[];
}

/** A constant the build exports, walked for its JSON. */
export interface DescribedConstant {
  readonly key: string;
  readonly json: ExportedJson;
  readonly annotations: readonly DescribedAnnotation[];
  /** Where each JSON pointer into its value is written. */
  readonly locations: Readonly<Record<string, string>>;
}

/** A part of an exported value the export can't write, at its location. */
export interface DescribedProblem {
  readonly location: string;
  readonly message: string;
}

/** What lowering describes of a program's interface (the banner). */
export interface DescribedInterface {
  readonly starts: readonly Omit<InterfaceStart, 'reaches'>[];
  readonly externs: readonly DescribedExtern[];
  readonly constants: readonly DescribedConstant[];
  readonly types: Readonly<Record<string, JsonSchema>>;
  readonly problems: readonly DescribedProblem[];
}

/** Describes a program's interface (the banner) as `Description` collects it. */
export class Description {
  readonly #lowering: Lowering;
  readonly #schemas: JsonSchemas;
  readonly #exported: ConstantExport;
  readonly #problems: DescribedProblem[] = [];
  readonly #functions: (FunctionDeclaration | ConstantDeclaration)[] = [];

  constructor(lowering: Lowering, exported: ConstantExport) {
    this.#lowering = lowering;
    this.#schemas = new JsonSchemas(lowering.checker);
    this.#exported = exported;
  }

  /** Every problem met so far. */
  get problems(): readonly DescribedProblem[] {
    return this.#problems;
  }

  /** Every function an exported value names so far, each a start the build must list. */
  get functions(): readonly (FunctionDeclaration | ConstantDeclaration)[] {
    return this.#functions;
  }

  /** `declaration`'s value walked for its JSON, with its annotations. */
  constant(declaration: ConstantDeclaration): DescribedConstant {
    const { checker, tables } = this.#lowering;
    const constant = tables.declared.writtenConstantOf(declaration);
    const module = checker.moduleOf(declaration);
    const locate = (path: Parameters<typeof writtenPart>[1]) =>
      this.#location(module, writtenPart(declaration.initializer, path).span);
    const exported =
      constant?.form === undefined || constant.type === undefined
        ? undefined
        : this.#exported.constant(declaration, constant.form, constant.type);
    this.#report(exported?.problems ?? [], locate);
    this.#functions.push(...(exported?.functions ?? []));
    return {
      key: qualifiedNameOf(checker, declaration),
      json: exported?.json ?? { kind: 'null' },
      annotations: this.#annotations(module, declaration, constantPlace(declaration)),
      locations: Object.fromEntries(
        (exported?.parts ?? []).map(({ pointer, path }) => [pointer, locate(path)]),
      ),
    };
  }

  /** What the build tells a host of each start in `listed`. */
  starts(listed: readonly Startable[]): readonly Omit<InterfaceStart, 'reaches'>[] {
    return listed.map((startable) => {
      const { target } = startable;
      const names = parameterNamesOf(this.#lowering, target);
      return {
        key: startable.key,
        runs: runsOf(startable),
        mark: startable.mark ?? null,
        async: startable.awaits,
        parameters: startable.parameters.map((type, index) => ({
          name: names[index] ?? `_${index}`,
          ...this.#typed(type),
        })),
        result: this.#typed(startable.outcome),
        location: this.#declarationLocation(target),
      };
    });
  }

  /** Every extern a host implements that the program's own modules declare. */
  externs(): readonly DescribedExtern[] {
    const { checker } = this.#lowering;
    return [...checker.program.modules].flatMap(([, module]) =>
      module.isStd === true
        ? []
        : module.tree.root.items.flatMap((item) => {
            if (item.kind === 'FunctionDeclaration' && item.isExtern && item.owner === undefined) {
              return [this.#externFunction(item)];
            }
            return item.kind === 'ExternConstantDeclaration' ? [this.#externConstant(item)] : [];
          }),
    );
  }

  /** The schema of every named type described so far, by key. */
  types(): Readonly<Record<string, JsonSchema>> {
    return this.#schemas.types;
  }

  #externFunction(declaration: FunctionDeclaration): DescribedExtern {
    const { checker, tables } = this.#lowering;
    const { parameters, result } = tables.declared.writtenSignatureOf(declaration);
    const awaited = awaitedOf(checker, result);
    const module = checker.moduleOf(declaration);
    return {
      key: keyOf(checker, declaration, parameters),
      kind: 'fn',
      mark: (declaration.qualifiers.kind satisfies Persistence | undefined) ?? null,
      async: awaited !== undefined,
      module,
      parameters: parameters.map(({ type }, index) => ({
        name: parameterNamesOf(this.#lowering, declaration)[index] ?? `_${index}`,
        ...this.#typed(type),
      })),
      result: this.#typed(awaited?.value ?? result),
      annotations: this.#annotations(module, declaration, functionPlace(declaration)),
      location: this.#declarationLocation(declaration),
    };
  }

  #externConstant(declaration: ExternConstantDeclaration): DescribedExtern {
    const { checker, tables } = this.#lowering;
    const module = checker.moduleOf(declaration);
    return {
      key: qualifiedNameOf(checker, declaration),
      kind: 'constant',
      mark: null,
      async: false,
      module,
      parameters: [],
      result: this.#typed(tables.declared.writtenTypeOf(declaration)),
      annotations: this.#annotations(module, declaration, constantPlace(declaration)),
      location: this.#declarationLocation(declaration),
    };
  }

  /** `type` as keys spell it, with its schema. */
  #typed(type: Type): { readonly type: KeyType; readonly schema: JsonSchema } {
    return { type: keyType(this.#lowering.checker, type), schema: this.#schemas.schemaOf(type) };
  }

  #annotations(
    module: ModuleId,
    item: LeavesAnchor & Annotatable & NodeOf<string>,
    place: Parameters<Lowering['checker']['annotations']['of']>[2],
  ): readonly DescribedAnnotation[] {
    const { checker } = this.#lowering;
    return checker.annotations.of(module, item, place).map(({ node, type, form }) => {
      const walked = this.#exported.annotation(item, form, type);
      this.#report(walked.problems, () => this.#location(module, node.span));
      this.#functions.push(...walked.functions);
      return { type: keyTypeText(keyType(checker, type)), json: walked.json };
    });
  }

  #report(
    problems: readonly ExportProblem[],
    locate: (path: ExportProblem['path']) => string,
  ): void {
    for (const { path, message } of problems) {
      this.#problems.push({ location: locate(path), message });
    }
  }

  #declarationLocation(
    declaration: FunctionDeclaration | ConstantDeclaration | ExternConstantDeclaration,
  ): string {
    const module = this.#lowering.checker.moduleOf(declaration);
    return this.#location(
      module,
      declaration.kind === 'VariableDeclaration' ? declaration.span : declaration.name.span,
    );
  }

  /** `<module>:<line>:<column>` of where `at` starts in `module`. */
  #location(module: ModuleId, at: AnchoredSpan): string {
    const { tree } = programModule(this.#lowering.checker.program, module);
    const { line, column } = lineMapOf(tree.source).positionAt(spanIn(tree, at).start);
    return `${module}:${line + 1}:${column + 1}`;
  }
}

/** The names of what `target` takes, as its declaration or its constant's lambda writes them. */
function parameterNamesOf(
  { tables }: Lowering,
  target: FunctionDeclaration | ConstantDeclaration,
): readonly (string | undefined)[] {
  const parameters =
    target.kind === 'FunctionDeclaration'
      ? target.parameters
      : (lambdaRunBy(tables.declared.writtenConstantOf(target)?.form)?.lambda.parameters ?? []);
  return parameters.map((parameter) =>
    parameter.kind === 'Parameter' ? parameter.name?.text : undefined,
  );
}
