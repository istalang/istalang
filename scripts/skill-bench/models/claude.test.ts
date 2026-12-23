/** What the `claude` CLI is given: nothing of this machine, and a conversation as one prompt. */

import { describe, expect, it } from 'vitest';
import { argumentsFor, promptOf } from './claude.ts';

describe('claude', () => {
  it('is run with no customization, setting, tool or session', () => {
    const line = argumentsFor('You write.');
    expect(line).toEqual(expect.arrayContaining(['--safe-mode', '--no-session-persistence']));
    expect(line[line.indexOf('--tools') + 1]).toBe('');
    expect(line[line.indexOf('--setting-sources') + 1]).toBe('');
    expect(line[line.indexOf('--system-prompt') + 1]).toBe('You write.');
  });

  it('is told a conversation in one prompt, its own answers named', () => {
    const prompt = promptOf([
      { role: 'user', text: 'Do it.' },
      { role: 'assistant', text: 'Done.' },
      { role: 'user', text: 'It is refused.' },
    ]);
    expect(prompt).toBe('Do it.\n\n# Your answer\n\nDone.\n\n# What came of it\n\nIt is refused.');
  });
});
