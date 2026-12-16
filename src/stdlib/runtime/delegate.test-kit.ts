/**
 * The host `delegate`'s tests share: a program's `charge`, a live extern only a job reaches, and a
 * host answering it with a receipt, counting its calls.
 */

import { runtimeImport } from '../../../test/main-runs.test-kit.ts';
import type { HostExterns } from '../../runtime/host/boundary/host-natives.ts';

export const chargeKey = '/pkg/main.charge(String)';

export const header = [runtimeImport, 'extern live async fn charge(id: String) -> String'];

/** A host's `charge` of an order's id. */
type Charge = (id: string) => Promise<string>;

/** A host whose `charge` answers with a receipt naming its id, counting its calls by id. */
export function countingHost(): {
  readonly host: HostExterns;
  readonly charge: Charge;
  readonly calls: Map<string, number>;
} {
  const calls = new Map<string, number>();
  const charge: Charge = (id) => {
    calls.set(id, (calls.get(id) ?? 0) + 1);
    return Promise.resolve(`receipt for ${id}`);
  };
  return { host: { [chargeKey]: charge }, charge, calls };
}
