/** An extern's key, spelled from its schema as the runtime binds it (the browser's toasts reach a view through it). */

import { describe, expect, it } from 'vitest';
import { showToast } from '../toast.schema.ts';
import { externKey, implement } from './externs.ts';

const KEY =
  '/lib/uikit/kit/show-toast.showToast(String, /lib/uikit/values/tone/tone.Tone, /lib/uikit/kit/toast-duration.ToastDuration)';

describe('an extern the kit declares', () => {
  it('is keyed by its generated module, its name and its parameters qualified by theirs', () => {
    expect(externKey(showToast)).toBe(KEY);
  });

  it('is implemented by name, its arguments taken in order', () => {
    const got: unknown[] = [];
    const { [KEY]: bound } = implement(showToast, (args) => got.push(args));
    bound?.('Saved', { _type: 'Success' }, { _type: 'Long' });
    expect(got).toEqual([
      { message: 'Saved', tone: { _type: 'Success' }, duration: { _type: 'Long' } },
    ]);
  });
});
