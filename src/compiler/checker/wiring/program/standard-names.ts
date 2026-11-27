/**
 * Compiler-owned names refer to a role's public interface, including forwarded declarations.
 * Private runtime hooks are looked up in the defining module's scope (§13.1, §19.1).
 */
import { isPrivate } from '../../../../foundation/language/names/naming.ts';
import type { WellKnownDeclaration } from '../../../../foundation/language/well-known/index.ts';
import type { Bindings } from '../../../binder/bindings.ts';
import type { CheckerContext, ProgramInputs } from '../../contexts/context.ts';
import { isNominalEntity, nominalType } from '../../types/type/index.ts';

export function standardNames(
  inputs: ProgramInputs,
  bindings: Bindings,
): Pick<CheckerContext, 'wellKnownEntity' | 'wellKnownType' | 'languageFunctions'> {
  function wellKnownEntity({ module, name }: WellKnownDeclaration) {
    const id = inputs.role(module);
    if (id === undefined) {
      return;
    }
    return isPrivate(name) ? bindings.topLevelNamed(id, name) : bindings.exportsOf(id).get(name);
  }
  return {
    wellKnownEntity,
    wellKnownType(declaration, typeArguments = []) {
      const entity = wellKnownEntity(declaration);
      return entity?.kind === 'type' && isNominalEntity(entity)
        ? nominalType(entity, typeArguments)
        : undefined;
    },
    languageFunctions(module, name) {
      const entity = wellKnownEntity({ module, name });
      return entity?.kind === 'functions' ? entity.overloads : [];
    },
  };
}
