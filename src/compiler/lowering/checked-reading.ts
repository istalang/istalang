/**
 * What a lowering of code not checked whole beforehand reads of the checker and names entries by,
 * checking as it goes: a constant's call, lowered while its program is checked, over code holding no
 * mistake (`cleanCodeOnly`), and a build, over the code it uses (`usedCodeOnly`). Lowering reads no
 * mistaken body, so its own rules hold for what it does read; `LoweredMistake` stops it at one.
 */

import { memo } from '../../foundation/structures/memo/index.ts';
import type { CheckedConstant, Checker } from '../checker/check.ts';
import type { CheckedClean } from '../checker/surface/declared/constants/constant-evaluator.ts';
import type { UsedCode } from '../checker/surface/used-code.ts';
import type { ModuleId } from '../program/module-ids.ts';
import { type DeclaredTypes, declaredTypesOf, LoweredMistake } from './declared-types.ts';
import { type EntryKeys, entryKeysOf } from './tables/instances/entry-keys.ts';
import { ownerInstance, ownerModule, ownerNode } from './tables/instances/index.ts';

/** The readers and keys a lowering checking as it goes uses in place of the tables' own. */
interface CheckedReading {
  readonly declared: DeclaredTypes;
  readonly keys: EntryKeys;
}

/**
 * What a lowering reads of `checker` and names entries by, giving a declaration's key and a body only
 * once `checkedClean` says everything checked holds no error, and a constant only with its value,
 * else stopping lowering there (`LoweredMistake`), before any of the body reading it is written: a
 * constant with none failed, its own call's failure reported.
 *
 * A key is asked for first, before any body: a call's argument may hold a lambda of a constant
 * declared twice (4005), whose two declarations no key tells apart.
 */
export function cleanCodeOnly(checker: Checker, checkedClean: CheckedClean): CheckedReading {
  const declared = declaredTypesOf(checker);
  const keys = entryKeysOf(checker);
  const cleanModules = new Map<ModuleId, boolean>();
  return {
    declared: {
      ...declared,
      bodyOf: (owner) => {
        const body = declared.bodyOf(owner);
        if (!checkedClean(ownerModule(checker, owner), ownerInstance(owner)?.declaration)) {
          throw new LoweredMistake('A body lowered holds a mistake checking reported.');
        }
        return body;
      },
      constantOf: (declaration) => valued(declared.constantOf(declaration)),
      constantNamed: (module, name) => valued(declared.constantNamed(module, name)),
      writtenConstantOf: (declaration) => valued(declared.writtenConstantOf(declaration)),
    },
    keys: {
      ...keys,
      declaration: (declaration) => {
        const module = checker.moduleOf(declaration);
        if (!memo(cleanModules, module, () => checkedClean(module))) {
          throw new LoweredMistake('A declaration named stands in a module holding a mistake.');
        }
        return keys.declaration(declaration);
      },
    },
  };
}

/** `constant`, with its value; one with none failed, which stops the lowering reading it. */
function valued(constant: CheckedConstant | undefined): CheckedConstant | undefined {
  if (constant !== undefined && constant.form === undefined) {
    throw new LoweredMistake('A constant lowered code reads has no value.');
  }
  return constant;
}

/**
 * What a lowering reads of `checker` and names entries by, using in `used` each declaration it
 * names, before its body is read: a body holding a mistake stops the entry reading it. Constants a
 * whole build only looks for starts in are read as written, so looking uses none.
 */
export function usedCodeOnly(checker: Checker, used: UsedCode): CheckedReading {
  const declared = declaredTypesOf(checker);
  const keys = entryKeysOf(checker);
  return {
    declared: {
      ...declared,
      bodyOf: (owner) => {
        const node = ownerNode(owner);
        if (node.kind !== 'Annotation') {
          used.use(node);
          if (used.isMistaken(node)) {
            throw new LoweredMistake('A body lowered holds a mistake checking reported.');
          }
        }
        return declared.bodyOf(owner);
      },
      constantOf: (declaration) => {
        used.use(declaration);
        return valued(declared.constantOf(declaration));
      },
      constantNamed: (module, name) => valued(declared.constantNamed(module, name)),
    },
    keys: {
      ...keys,
      declaration: (declaration) => {
        used.use(declaration);
        return keys.declaration(declaration);
      },
    },
  };
}

/**
 * What `lower` gives; none where a mistake in code `used` holds stops it, whatever invariant of
 * checked code it broke first.
 */
export function unlessMistaken<Lowered>(used: UsedCode, lower: () => Lowered): Lowered | undefined {
  try {
    return lower();
  } catch (error) {
    if (used.holdsMistake()) {
      return undefined;
    }
    throw error;
  }
}
