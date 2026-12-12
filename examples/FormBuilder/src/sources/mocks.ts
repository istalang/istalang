/**
 * The sources both sample forms import (geo, approvals), mocked, by extern key: what the app serves
 * the forms with, and the demos' hosts too, so every run of a sample form sees the same data.
 */

import type { Sources } from '../../form-builder/renderer/form-session.ts';

export const sourceMocks = {
  '/pkg/src/sources/geo.countries(String)': () => [
    { id: 'de', name: 'Germany' },
    { id: 'nl', name: 'Netherlands' },
  ],
  '/pkg/src/sources/geo.cities(String)': () => [{ id: 'ber', name: 'Berlin' }],
  '/pkg/src/sources/geo.regions()': () => [{ code: 'eu', name: 'Europe' }],
  '/pkg/src/sources/approvals.ask(String, Int)': () => true,
  '/pkg/src/sources/approvals.ask(String, String)': () => true,
} satisfies Sources;
