import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

/** `body`, the statements of a function over a `Point`, as a module. */
function module(body: string): string {
  const indented = body
    .trim()
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n');
  return `struct Point { x: Int, y: Int }\n\nfn subject(i: Int, j: Int):\n${indented}\n`;
}

const point = 'let p = Point{x: 1, y: 2}';

describe('the places one assignment writes (§4.5)', () => {
  it('may not be one field spelled by name and by a literal key', () => {
    expect(reported(module(`${point}\np.x, p["x"] = (3, 4)`))).toEqual({
      codes: [checkerDiagnostics.assignedTwice.code],
      spanTexts: ['p["x"]'],
    });
  });

  it('may be two fields, however spelled', () => {
    expect(reported(module(`${point}\np.x, p["y"] = (3, 4)`))).toEqual(reportedNothing);
  });

  it('may be elements, whose keys are known only when running, even one literal twice', () => {
    const body = 'let xs = [1, 2]\nxs[i], xs[j] = (1, 2)\nxs[0], xs[0] = (3, 4)';
    expect(reported(module(body))).toEqual(reportedNothing);
  });
});
