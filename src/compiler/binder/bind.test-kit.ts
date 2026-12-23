/**
 * Programs bound with the real prelude, and what tests observe of them: the binder's diagnostics
 * per module, which declaration a name resolves to, and every name resolved over the corpus.
 *
 * A resolution is asserted as "the n-th `x` in this module resolves to the m-th `x`", identifiers
 * found by their text in source order, so a test reads as its source and needs no offsets.
 */

import namesLib from '../../../test/conformance/13-modules-and-packages/01-modules/names-lib.ista';
import namesMain from '../../../test/conformance/13-modules-and-packages/01-modules/names-main.ista';
import { invalidPrograms, runPrograms } from '../../../test/conformance/harness/tree.ts';
import type { SideProgramRunner } from '../../definition/run/side-programs.ts';
import { type Reported, reportedIn } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { memo } from '../../foundation/structures/memo/index.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { stdEnvironment, stdlibLoader, stdRoles } from '../../stdlib/stdlib-loader.ts';
import { startFrom } from '../checker/wiring/program/program-checking.ts';
import { diagnose } from '../compile.ts';
import type { ModuleId } from '../program/module-ids.ts';
import { programModule } from '../program/modules.ts';
import type { Files, ProgramOfOptions } from '../program/program.test-kit.ts';
import { idOf, moduleAt, programOf } from '../program/program.test-kit.ts';
import type { Program } from '../program/program.ts';
import { nameDeclaredBy } from '../syntax/declarations/index.ts';
import { type Identifier, isWrittenName } from '../syntax/tree/node.ts';
import { nodesUnder, parentOf } from '../syntax/tree/traversal.ts';
import { bindProgram } from './bind.ts';
import type { Entity } from './entities/index.ts';

/**
 * The program rooted at the first of `files`, with the prelude. Without a `previous`, the prelude
 * is parsed once per test file, not per program.
 */
export function preludeProgramOf(files: Files, previous?: Program): Program {
  const { prelude, math, strings } = stdRoles();
  const options = { roles: { prelude, math, strings }, loaders: [stdlibLoader()] };
  return programOf(files, {
    ...options,
    previous: previous ?? reusedBase('prelude-only', options),
  });
}

/**
 * The program rooted at `roots` of `files`, the first of them by default, as an app loads it: with
 * every std module, its constants' calls run on `sideRunner` where given. Without a `previous`, the
 * std modules every program loads are parsed once per worker, not per program, and what most
 * programs ask of them is checked once too (../checked-std.sweep.test.ts holds that this changes
 * nothing); a program on a test's own runner is checked from nothing, since what a checker found of
 * constants' calls holds for the one runner.
 */
export function stdProgramOf(
  files: Files,
  previous?: Program,
  roots?: readonly string[],
  sideRunner?: SideProgramRunner,
): Program {
  const isShared = sideRunner === undefined || sideRunner === testSideRunner;
  if (previous !== undefined || !isShared) {
    return stdProgramApart(files, previous, roots, sideRunner);
  }
  return overCheckedStd(sideRunner, (std) => ({
    program: stdProgramApart(files, std, roots, sideRunner),
  })).program;
}

/** `stdProgramOf`, its checker taking over nothing. */
export function stdProgramApart(
  files: Files,
  previous?: Program,
  roots?: readonly string[],
  sideRunner?: SideProgramRunner,
): Program {
  const options = stdEnvironment();
  return programOf(files, {
    ...options,
    roots,
    previous: previous ?? reusedBase('std-only', options),
    sideRunner,
  });
}

/** The program every other on one side runner starts from, by its side runner. */
const checkedStds = new Map<SideProgramRunner | undefined, Program>();

/**
 * How many whole programs `checkedStd` checks: what they ask of the std is most of what any does.
 * Eight take 0.4 s, once per worker, and halve a program's check; the whole std would take 4.5 s,
 * and save each program 10 ms more.
 */
const stdAskers = 8;

/** A program diagnosed already, holding what whole programs of the corpus ask of the std. */
export function checkedStd(sideRunner: SideProgramRunner | undefined): Program {
  return memo(checkedStds, sideRunner, () => {
    const whole = runPrograms.filter(({ text }) => !text.includes("from '."));
    const every = Math.ceil(whole.length / stdAskers);
    const askers = whole.filter((_, index) => index % every === 0);
    const files = Object.fromEntries(askers.map(({ text }, index) => [`asker-${index}`, text]));
    const program = stdProgramApart(files, undefined, Object.keys(files), sideRunner);
    diagnose(program);
    return program;
  });
}

/**
 * What `load` makes given the std's trees, its program taking over what is checked already of the
 * std for `sideRunner`, once it is checked: how `stdProgramOf` and a test loading a project share it.
 */
export function overCheckedStd<Loaded extends { readonly program: Program }>(
  sideRunner: SideProgramRunner | undefined,
  load: (std: Program) => Loaded,
): Loaded {
  const loaded = load(reusedBase('std-only', stdEnvironment()));
  startFrom(loaded.program, () => checkedStd(sideRunner));
  return loaded;
}

const bases = new Map<string, Program>();

/**
 * A program of nothing but what `options` loads beside an empty module named `name`, made once per
 * test file: a `previous` whose trees every program loaded alike reuses.
 */
function reusedBase(name: string, options: ProgramOfOptions): Program {
  return memo(bases, name, () => programOf({ [`${name}.ista`]: '' }, options));
}

/** What the binder reported in module `key` (default: the first file). */
export function boundReport(files: Files, key = Object.keys(files)[0] ?? ''): Reported {
  const program = preludeProgramOf(files);
  return reportedIn(
    moduleAt(program, key).tree.source,
    bindProgram(program).diagnosticsOf(idOf(key)),
  );
}

/** The identifiers spelled `text` in module `key`, in source order. */
export function namesIn(program: Program, key: string, text: string): readonly Identifier[] {
  const { tree } = moduleAt(program, key);
  return nodesUnder(tree, tree.root).filter(
    (node): node is Identifier => node.kind === 'Identifier' && node.text === text,
  );
}

/** What the `index`-th `text` of module `key` denotes. */
export function entityOfName(
  program: Program,
  key: string,
  text: string,
  index: number,
): Entity | undefined {
  const name = namesIn(program, key, text)[index];
  return name === undefined ? undefined : bindProgram(program).entityOf(idOf(key), name);
}

/** The name an entity was declared with; undefined for a primitive or a set of candidates. */
export function declaringName(entity: Entity | undefined): Identifier | undefined {
  switch (entity?.kind) {
    case 'variable':
      return entity.name;
    case 'functions':
      return entity.overloads[0]?.name;
    case 'type':
      return nameDeclaredBy(entity.declaration);
    case 'variant':
      return entity.variant.name;
    case 'self':
      return entity.owner.name;
    case 'namespace':
      return entity.imported.alias;
    default:
      return;
  }
}

/** A name the binder resolved, and what it denotes. */
interface ResolvedName {
  readonly module: ModuleId;
  readonly name: Identifier;
  readonly entity: Entity;
}

/** Every name of `module` the binder resolved, in source order. */
export function resolvedNames(program: Program, module: ModuleId): readonly ResolvedName[] {
  const bindings = bindProgram(program);
  const { tree } = programModule(program, module);
  return nodesUnder(tree, tree.root).flatMap((name) => {
    const entity = name.kind === 'Identifier' ? bindings.entityOf(module, name) : undefined;
    return name.kind === 'Identifier' && entity !== undefined ? [{ module, name, entity }] : [];
  });
}

/** A program of the corpus, and the modules of it to observe. */
export interface CorpusProgram {
  readonly program: Program;
  readonly modules: readonly ModuleId[];
}

/**
 * The corpus, bound: each corpus program, the modules of `names/` importing each other, and every
 * std module once.
 */
export function boundCorpus(): readonly CorpusProgram[] {
  const programs = [...runPrograms, ...invalidPrograms].map(({ text }) => ({
    program: stdProgramOf({ main: text }),
    modules: [idOf('main')],
  }));
  const names = stdProgramOf({ 'names-main': namesMain, 'names-lib': namesLib });
  const std = stdProgramOf({ main: '' });
  const stdModules = [...std.modules.values()].filter(({ isStd }) => isStd).map(({ id }) => id);
  return [
    ...programs,
    { program: names, modules: [idOf('names-main'), idOf('names-lib')] },
    { program: std, modules: stdModules },
  ];
}

const bindingPatterns = new Set(['NamePattern', 'BindFieldPattern', 'AsPattern', 'RestPattern']);

/**
 * Whether `resolved` names its entity by looking it up: not a part after the head of a qualified
 * name, which linking walks to; not a call only argument-dependent lookup can resolve; not the other
 * module's name a re-export or a renaming import names; not a name that declares, every
 * overload's own included; and not a name written nowhere.
 */
export function isLookedUp(program: Program, { module, name, entity }: ResolvedName): boolean {
  const parent = parentOf(programModule(program, module).tree, name);
  if (parent?.kind === 'ImportedName') {
    // A re-export's name, and an import's renamed one, name an export of the other module; a
    // renaming import's alias declares a name of this module's (§13.1). Neither is looked up here.
    const directive = parentOf(programModule(program, module).tree, parent);
    if (directive?.kind === 'ExportDeclaration' || parent.alias !== undefined) {
      return false;
    }
  }
  const isTail =
    (parent?.kind === 'MemberAccess' && parent.member === name) ||
    ((parent?.kind === 'NamedType' || parent?.kind === 'NamePattern') &&
      parent.path.indexOf(name) > 0);
  const isDeclaring =
    declaringName(entity) === name ||
    // A binder's name declares: alternatives' `infer V` share one variable, declared by the first
    // alone, yet each declares it (§8.5).
    parent?.kind === 'TypeBinder' ||
    (entity.kind === 'functions' && entity.overloads.some((overload) => overload.name === name)) ||
    (entity.kind === 'variable' && bindingPatterns.has(parent?.kind ?? ''));
  const findsNoOverload = entity.kind === 'functions' && entity.overloads.length === 0;
  return !(isTail || isDeclaring || findsNoOverload || !isWrittenName(name));
}
