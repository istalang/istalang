/**
 * Where something is used, for checks that report there: how they report, at the span the site
 * stands at, and whether values cross to the host there. What a check searches never depends on
 * where it is used (witnesses are coherent, §8.2); a site only changes what is judged there: a codec
 * trait is met by its codec alone, without the Sendable it implies, where values cross to the host or
 * witnesses are looked up for what was judged where it was made (`codecsAlone`), and a clash check's
 * trial call takes its type parameters
 * as meeting every bound (`meetingEveryBound`), standing for any type both functions take. A
 * search whose failure its caller reports as a whole, or that can't fail, searches through a site
 * that reports nothing, and whose instantiations it notes for no check.
 */

import type { Diagnostic } from '../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { type TypeBinder, typeParametersOf } from '../../syntax/declarations/binders.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import { functionCallsWithin } from '../surface/calls/call-walks.ts';
import {
  allWitnessCalls,
  type FunctionCall,
  type Witnesses,
} from '../surface/calls/resolved-call.ts';
import type { Substitution } from '../types/parts/substitution.ts';
import { substitutionFor } from '../types/parts/substitution-building.ts';
import { type Type, typeParameterOf } from '../types/type/index.ts';
import type { CheckerContext, Instantiable } from './context.ts';
import type { SoughtWitness } from './goals.ts';

export interface UseSite {
  readonly checker: CheckerContext;
  /** Reports the diagnostic `diagnosticAt` makes at the site's span; a silent site reports none. */
  readonly report: (diagnosticAt: (at: AnchoredSpan) => Diagnostic<AnchoredSpan, ModuleId>) => void;
  /**
   * Whether a codec trait is met here by its codec alone, without the Sendable it implies. Encodable
   * and Decodable imply Sendable because a value that goes through JSON and back is a copy, sent; a
   * disposable host type isn't sendable, since a copy would be a second handle to the one resource,
   * but where values cross to the host as JSON (§17.2, §17.4, `hostSite`), its own host takes it
   * back, so only its codecs matter. A lookup of the witnesses an instance or an `any` value was
   * made with (`lookupSite`) judges nothing: what it finds was judged where it was made.
   */
  readonly codecsAlone: boolean;
  /**
   * The type parameters taken here as meeting every trait and shape asked of them, and every
   * `within` bound sharing a type with their own, in every search asked here: a clash check's trial
   * call's (constructs/declarations/functions/clashes/index.ts). A member union is judged as
   * declared: inference fills one only so.
   */
  readonly meetingEveryBound?: readonly TypeBinder[] | undefined;
  /**
   * Notes that the instantiation made here gives `declaration` `typeArguments` and passes it
   * `witnesses`, each run instantiated with what it is passed for: every type `match` they reach
   * reduces for them (§4.6), checked with the site's module; a silent site notes none.
   */
  readonly instantiates: (
    declaration: Instantiable,
    typeArguments: Substitution,
    witnesses?: Witnesses,
  ) => void;
  /**
   * Notes that a witness search asked here looked for `sought`'s declared witness, which a function
   * of the site's module that would meet it, but can't be declared as one, is passed over for
   * (§8.2); a silent site notes none.
   */
  readonly seeksWitness: (sought: SoughtWitness) => void;
  /**
   * The mark of the code at the site, which a mark parameter nothing fixes settles to (proposal 8,
   * Rule 3); none outside code, where only what fixes one does.
   */
  readonly codeMark?: Type | undefined;
  /**
   * `type`, an instantiation's type argument whose constraints choose witnesses now, settled first
   * where a local's uses still decide it (proposal 21, Rule 2; `Locals.settledNow`); as it is
   * outside code.
   */
  readonly settled?: ((type: Type) => Type) | undefined;
}

/**
 * The code a body site stands in: its module, the kind of the function it is in, and what its
 * locals' uses still decide (`Locals.settledNow`).
 */
interface BodyPlace {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly codeMark: Type;
  readonly scopes: { readonly settledNow: (type: Type, site: NodeOf<string>) => Type };
}

/**
 * The use site `node` makes in a body's code, at `at`, reporting in its module, of its function's
 * kind; what a choice made there settles names `node`.
 */
export function bodySite(place: BodyPlace, node: NodeOf<string>, at = node.span): UseSite {
  const { scopes } = place;
  return {
    ...useSite(place.checker, place.module, at),
    codeMark: place.codeMark,
    settled: (type) => scopes.settledNow(type, node),
  };
}

/** A use site at `at` in `module`, reporting through the module's checker. */
export function useSite(checker: CheckerContext, module: ModuleId, at: AnchoredSpan): UseSite {
  return {
    checker,
    report: (diagnosticAt) => checker.report(module, diagnosticAt(at)),
    codecsAlone: false,
    instantiates: (declaration, typeArguments, witnesses = new Map()) => {
      checker.noteCheck(module, { kind: 'instantiates', at, declaration, typeArguments });
      for (const witness of witnessCallsOf(witnesses)) {
        checker.noteCheck(module, {
          kind: 'instantiates',
          at,
          declaration: witness.function,
          typeArguments: substitutionFor(
            typeParametersOf(witness.function.typeParameters),
            witness.typeArguments,
          ),
        });
      }
    },
    seeksWitness: (sought) => checker.noteCheck(module, { kind: 'witness', at, ...sought }),
  };
}

/** The type parameter `type` is, when `site` takes it as meeting every bound. */
export function meetingEveryBoundAt(site: UseSite, type: Type): TypeBinder | undefined {
  const declaration =
    type.kind === 'parameter' && type.memberOf === undefined ? typeParameterOf(type) : undefined;
  return declaration !== undefined && site.meetingEveryBound?.includes(declaration) === true
    ? declaration
    : undefined;
}

/** A site that only searches, reporting nothing. */
export function searchSite(checker: CheckerContext): UseSite {
  return { checker, codecsAlone: false, ...silence };
}

/** The same site, where values cross to the host, so a codec trait is met by its codec alone. */
export function hostSite(site: UseSite): UseSite {
  return { ...site, codecsAlone: true };
}

/**
 * A site that looks up the witnesses an instance or an `any` value was made with, judged where it
 * was made, so a codec trait is met by its codec alone there, as wherever it was made.
 */
export function lookupSite(checker: CheckerContext): UseSite {
  return { ...searchSite(checker), codecsAlone: true };
}

/** The same site, reporting nothing. */
export function silent(site: UseSite): UseSite {
  return { ...site, ...silence };
}

/** What a site reporting nothing does with each of its reports and notes: nothing. */
const silence: Pick<UseSite, 'report' | 'instantiates' | 'seeksWitness'> = {
  report: () => undefined,
  instantiates: () => undefined,
  seeksWitness: () => undefined,
};

/**
 * The same site, reporting nothing, but noting the witnesses its searches seek: a judge whose
 * failure its caller reports again, at a use needing what it judges.
 */
export function judging(site: UseSite): UseSite {
  return { ...silent(site), seeksWitness: site.seeksWitness };
}

/** Every call of a declared function `witnesses` make, nested ones included. */
function witnessCallsOf(witnesses: Witnesses): readonly FunctionCall[] {
  return allWitnessCalls(witnesses).flatMap(functionCallsWithin);
}
