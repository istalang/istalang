/**
 * A nominal declaration's identity (§7.2, §17.2, §5.4), read off the declaration, never its name: a
 * value has none, a handle has one, and where its object lives is the handle's kind. The type model
 * reads it here, beneath everything that asks whether a type is a handle (../properties/handles.ts).
 */

import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import type { ModifierWord } from '../../../syntax/tokens/words/modifiers.ts';

/** Whether `declaration`'s values are handles, which every copy shares. */
export function isHandleDeclaration(declaration: NominalDeclaration): boolean {
  return identityOf(declaration) !== 'value';
}

/** What identity the values of `declaration`'s types have. */
export function identityOf(declaration: NominalDeclaration): Identity {
  switch (declaration.kind) {
    case 'StructDeclaration':
    case 'EnumDeclaration':
      return 'value';
    case 'SharedStructDeclaration':
      return 'instance';
    case 'ExternStructDeclaration':
      return declaration.handle === undefined ? 'value' : externIdentities[declaration.handle];
    default: {
      const unhandled: never = declaration;
      return unhandled;
    }
  }
}

type Identity = 'value' | 'instance' | 'global' | 'process';

const externIdentities = {
  shared: 'instance',
  sendable: 'global',
  live: 'process',
} as const satisfies Record<ModifierWord<'handle'>, Identity>;
