/**
 * What a `park` keeps (../analysis/kept.ts, docs/arch/definition.md "Frames"): exactly the registers
 * its code goes on to need, its `dst` aside, each named once, and no two parks of an entry at one
 * site. Every optimizer pass renames a keep as any operand, so a build, optimized or not, holds
 * this or a pass broke it; a snapshot is written and read by it.
 */

import { keptAt } from '../analysis/kept.ts';
import type { CodeFunction } from '../tables/functions.ts';

/** Every way `entry`'s parks break the rules above, each a message naming the park. */
export function keepIssues(entry: CodeFunction): readonly string[] {
  const issues: string[] = [];
  const sites = new Set<string>();
  entry.instructions.forEach((each, at) => {
    if (each.kind !== 'park') {
      return;
    }
    const where = `the park at ${String(at)} (${each.site})`;
    if (sites.has(each.site)) {
      issues.push(`${where} shares its site with another park.`);
    }
    sites.add(each.site);
    const keeps = each.keeps.map(({ register }) => register).toSorted((a, b) => a - b);
    // Asked here, not ahead of the parks: most entries have none, and it analyzes the whole entry.
    const needed = keptAt(entry)(at);
    if (keeps.join() !== needed.join()) {
      issues.push(
        `${where} keeps r[${keeps.join()}], its code goes on to need r[${needed.join()}].`,
      );
    }
    const keys = each.keeps.map(({ key }) => key);
    const twice = keys.filter((key, index) => keys.indexOf(key) !== index);
    if (twice.length > 0) {
      issues.push(`${where} keeps two registers by ${twice.join(', ')}.`);
    }
  });
  return issues;
}
