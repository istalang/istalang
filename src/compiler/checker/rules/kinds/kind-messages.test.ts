/**
 * What the kinds' diagnostics say (proposal 8, Rules 2–4; proposal 23): each names what its reader
 * must change, the callee, the type or the bound to widen. Which programs report which code is the
 * conformance tree's (test/conformance/09-marks/); these tests hold the wording only.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { liveResource, reportedMessages, socket } from './kinds.test-kit.ts';

const codes = checkerDiagnostics;

/** A trait whose associated type is bounded `Default` and `bound`, and a type giving it live data. */
function liveData(bound: string): readonly string[] {
  return [
    ...liveResource,
    `trait HasData { type Data: Default${bound} }`,
    'struct Box { type Data = LiveResource }',
    `${bound.includes('Live') ? 'live fn' : 'fn'} useData<T: HasData>() -> Int:`,
    '  const x = T.Data.default()',
    '  0',
  ];
}

describe('calls between kinds', () => {
  it('names the callee simple code calling what is of a kind calls', () => {
    const { codes: found, messages } = reportedMessages(
      'ista async fn bg() -> Int: 1',
      'fn startBg(): const pending = bg()',
    );
    expect(found).toContain(codes.unmarkedCalls.code);
    expect(messages.join()).toContain("'bg'");
  });

  it("names the call whose mark is fixed above its caller's", () => {
    const { codes: found, messages } = reportedMessages(
      'K async fn retry<K in Persistence, T>(f: Fn<(), Future<T, K>, K>, times: Int) -> T: await f()',
      'live async fn fetchLive() -> Int: 1',
      'ista async fn caller() -> Int: await retry(fetchLive, 3)',
    );
    expect(found).toContain(codes.kindsMeet.code);
    expect(messages.join()).toContain("'retry'");
  });

  it('names both kinds where an ista work meets a live handler', () => {
    const { codes: found, messages } = reportedMessages(
      'ista fn istaParsed(text: String) -> Result<Int, String>: Err(text)',
      'live fn liveCount() -> Int: 1',
      'ista async fn f() -> Int: try { istaParsed("") } catch fn(e): liveCount()',
    );
    expect(found).toEqual([codes.kindsMeet.code]);
    expect(messages).toEqual(["ista code calls nothing live: 'liveCount' is live (§9.1)."]);
  });

  it('names the generic callee whose bound lets it be live, which ista code may not call', () => {
    const { codes: found, messages } = reportedMessages(
      ...liveData(' & DataKind<Live>'),
      'ista fn main() -> Int: useData<Box>()',
    );
    expect(found).toEqual([codes.kindsMeet.code]);
    expect(messages[0]).toContain("'useData'");
  });
});

describe('what a type declares it holds', () => {
  it('says a tuple of both kinds holds both, which no code may handle', () => {
    const { messages } = reportedMessages(socket, 'ista fn g(x: (Socket, Slot<Int>)): ()');
    expect(messages.join()).toContain('(Socket, Slot<Int>) holds both kinds of data');
  });

  it("asks for a field's type where its default makes data of a kind", () => {
    const { codes: found, messages } = reportedMessages(
      'struct Box { slot = Slot.create<Int>() }',
      'ista fn make() -> Box: Box{}',
    );
    expect(found).toContain(codes.unmarkableHolds.code);
    expect(messages.join()).toContain('write the type of the field whose default makes it');
  });
});

describe('a bound a type giving data of another kind fails', () => {
  it.each(['', ' & DataKind<Never>'])(
    'names the type and both kinds where an associated type bounded %j is given live data',
    (bound) => {
      const { codes: found, messages } = reportedMessages(
        ...liveData(bound),
        'ista async fn run() -> Int: useData<Box>()',
      );
      expect(found).toEqual([codes.notConforming.code]);
      expect(messages[0]).toContain('Box');
      expect(messages[0]).toContain('DataKind<Never>');
      expect(messages[0]).toContain('DataKind<Live>');
    },
  );

  it('names the kind a struct constraint deriving its kind only through itself needs', () => {
    const { codes: found, messages } = reportedMessages(
      ...liveResource,
      'trait Linked { type Child: { next: Self.Child?, r: LiveResource } }',
      'struct Chain { next: Chain?, r: LiveResource }',
      'struct Owner { type Child = Chain }',
      'fn hold<T: Linked>(of: T? = none) -> Int: 0',
      'ista async fn run() -> Int: hold<Owner>()',
    );
    expect(found).toEqual([codes.notConforming.code]);
    expect(messages[0]).toContain('DataKind<Live>');
  });

  it('names the bound a live type fails once', () => {
    const { messages } = reportedMessages(
      ...liveResource,
      'fn need<U: DataKind<Never>>(of: U? = none) -> Int: 0',
      'live fn main() -> Int: need<LiveResource>()',
    );
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('Never');
  });
});
