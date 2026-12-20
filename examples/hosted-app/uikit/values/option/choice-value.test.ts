/** A choice's identity is its JSON: equal values one choice and one key, a pick found back by key. */

import { describe, expect, it } from 'vitest';
import { sameValue, valueKey, valueOfKey } from '../../kit/value-key.ts';
import { choiceText } from './choice-value.ts';

const QUOTE = /["']/u;

describe('a choice value', () => {
  it('is one choice with an equal value, whatever object holds it', () => {
    expect(sameValue({ _type: 'Approve' }, { _type: 'Approve' })).toBe(true);
    expect(sameValue({ _type: 'Approve' }, { _type: 'Reject' })).toBe(false);
    expect(sameValue('a', 'a')).toBe(true);
  });

  it('keys a string apart from the number its text reads as', () => {
    expect(valueKey('1')).not.toBe(valueKey(1n));
  });

  it('has a key with no quote, so a CSS selector takes it unescaped', () => {
    expect(valueKey({ _type: 'Approve' })).not.toMatch(QUOTE);
  });

  it('finds the value a key stands for, and none for a key no value has', () => {
    const values = [{ _type: 'Approve' }, { _type: 'Reject' }];
    expect(valueOfKey(values, valueKey({ _type: 'Reject' }))).toEqual({ _type: 'Reject' });
    expect(valueOfKey(values, valueKey('Reject'))).toBeUndefined();
  });

  it('reads as itself when a string, else as its JSON, never as [object Object]', () => {
    expect(choiceText('typed')).toBe('typed');
    expect(choiceText({ _type: 'Approve' })).toBe('{"_type":"Approve"}');
  });
});
