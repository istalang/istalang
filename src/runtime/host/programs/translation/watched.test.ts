/**
 * An instance of a program gone that another, still going on, watches the end of (§17.1): only the
 * world running it takes it over, so what its dropped fields held is disposed there alone, and what
 * keeps it from being taken over is no trouble of its watcher's.
 */

import { describe, expect, it } from 'vitest';
import type { DeployedProgram } from '../../entries/programs.ts';

import { type Built, built, call, upgraded, waiting } from './translation.test-kit.ts';

describe('an instance another watches', () => {
  /** A parent waiting on a child it spawned, the child holding `field` and waiting too. */
  const watching = (field: string, made: string, waits: string) =>
    built(
      ...waiting,
      'extern fn closed(name: String)',
      'shared struct Lease { name: String }',
      'fn dispose(self: Lease): closed(self->name)',
      `shared struct State { n: Int${field} }`,
      `ista const state = new State{n: 1${made}}`,
      'ista const kept = new Lease{name: "kept"}',
      // Read apart from the frame that waits, whose code a changed State would change.
      'ista fn touched() -> Int:',
      '  _ = kept->name',
      '  state->n',
      'ista async fn child() -> Int:',
      '  const n = touched()',
      '  const said = await answers.receive()',
      `  ${waits}`,
      'ista async fn parent() -> Int:',
      '  const spawned = spawn child()',
      '  match await spawned.result():',
      '    case Ok(n): n',
      '    case Err(_): -1',
    );
  const held = watching(
    ', lease: Lease',
    ', lease: new Lease{name: "dropped"}',
    'n + said.length()',
  );
  const call_ = call('parent', 'parent()');

  /** `held`'s parent and child left waiting, then `newer` over their store, what it closes noted. */
  async function left(newer: Built) {
    const closed: unknown[] = [];
    const externs = {
      '/pkg/main.closed(String)': (name: unknown) => {
        closed.push(name);
        return null;
      },
    };
    const both = async (program: DeployedProgram) => {
      await program.activate('case', { call: call_ });
      await program.activate('case/1');
    };
    return { ...(await upgraded(held, newer, both, externs)), closed };
  }

  it('has what its dropped field held disposed as it is taken over, not as it is watched', async () => {
    const { program, closed } = await left(watching('', '', 'n + said.length()'));
    await program.activate('case');
    await program.activate('case');
    expect(closed).toEqual([]);
    await program.activate('case/1');
    await program.activate('case/1');
    expect(closed).toEqual(['dropped']);
  });

  it('is refused alone where it has no counterpart, whoever watches it going on', async () => {
    const { program } = await left(watching('', '', 'n - said.length()'));
    expect((await program.activate('case')).state.kind).toBe('waiting');
    await expect(program.activate('case/1')).rejects.toMatchObject({ reason: 'untranslatable' });
  });
});
